"""Compare apartment asking prices against training-only comparable listings."""

import json

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    cohen_kappa_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.model_selection import KFold, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .train import FEATURES, make_ridge

LABELS = ["Cheap", "Fair", "Expensive"]
LOWER, UPPER = 0.85, 1.15
MIN_COMPARABLES = 20
PRICE_FLOOR = 100_000


def categories(ratio):
    return np.select([ratio < LOWER, ratio > UPPER], [0, 2], default=1)


def market_data(listings):
    """Use location and one of three floor-area bands (in square metres)."""
    return pd.DataFrame({
        "city": listings.city_slug.str.strip().str.lower().fillna(""),
        "district": listings.district_name.str.strip().str.lower().fillna(""),
        "size": np.digitize(listings.surface, [65, 110]),
        "unit_price": listings.price / listings.surface,
    }, index=listings.index)


def comparable_prices(reference, listings):
    """Use the most local group with at least 20 listings, or a broad fallback."""
    catalog, query = market_data(reference), market_data(listings)
    unit_prices = pd.Series(np.nan, index=listings.index)
    for keys in (["city", "district", "size"], ["city", "size"], ["city"], ["size"]):
        eligible = catalog.loc[catalog.district.ne("")] if "district" in keys else catalog
        groups = eligible.groupby(keys).unit_price.agg(["size", "median"])
        medians = groups.loc[groups["size"].ge(MIN_COMPARABLES), "median"]
        lookup = query.join(medians.rename("benchmark"), on=keys).benchmark
        unit_prices = unit_prices.fillna(lookup)
    return unit_prices.fillna(catalog.unit_price.median()).to_numpy() * listings.surface.to_numpy()


def classifier_features(asking, ridge, surface):
    positive_ridge = np.maximum(ridge, PRICE_FLOOR)
    return np.column_stack([
        np.log(asking / positive_ridge),
        np.log(surface),
        np.log(positive_ridge / surface),
    ])


def ordinal_probabilities(models, features):
    at_least_fair, expensive = (model.predict_proba(features)[:, 1] for model in models)
    overlap = at_least_fair < expensive
    midpoint = (at_least_fair[overlap] + expensive[overlap]) / 2
    at_least_fair[overlap] = midpoint
    expensive[overlap] = midpoint
    return np.column_stack([1 - at_least_fair, at_least_fair - expensive, expensive])


def train_assessment(listings):
    train, test = train_test_split(listings, test_size=0.2, random_state=42)
    ridge_oof = np.empty(len(train))
    comparables_oof = np.empty(len(train))
    for fit_index, validation_index in KFold(5, shuffle=True, random_state=42).split(train):
        fit, validation = train.iloc[fit_index], train.iloc[validation_index]
        ridge = make_ridge().fit(fit[FEATURES], fit.price)
        ridge_oof[validation_index] = ridge.predict(validation[FEATURES])
        comparables_oof[validation_index] = comparable_prices(fit, validation)

    training_labels = categories(train.price.to_numpy() / comparables_oof)
    features = classifier_features(train.price, ridge_oof, train.surface)
    ordinal = [
        make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000)).fit(features, training_labels > cut)
        for cut in (0, 1)
    ]

    final_ridge = make_ridge().fit(train[FEATURES], train.price)
    ridge_test = final_ridge.predict(test[FEATURES])
    estimated = pd.Series(ridge_test, index=test.index)
    correlations = {method: test.price.corr(estimated, method=method) for method in ("pearson", "spearman")}
    proxy_test = categories(test.price.to_numpy() / comparable_prices(train, test))
    served = ridge_test > 0
    evaluation = test.loc[served]
    actual = proxy_test[served]
    scores = ordinal_probabilities(ordinal, classifier_features(evaluation.price, ridge_test[served], evaluation.surface))
    predicted = scores.argmax(axis=1)
    rule = categories(evaluation.price.to_numpy() / ridge_test[served])
    majority = np.full_like(actual, np.bincount(training_labels).argmax())

    def classification_metrics(labels):
        return {
            "accuracy": accuracy_score(actual, labels),
            "balancedAccuracy": balanced_accuracy_score(actual, labels),
            "macroF1": f1_score(actual, labels, average="macro"),
            "weightedKappa": cohen_kappa_score(actual, labels, weights="quadratic"),
        }

    metrics = {
        "trainRows": len(train),
        "testRows": len(test),
        "classificationRows": len(evaluation),
        "labels": LABELS,
        "regression": {
            "mae": mean_absolute_error(test.price, ridge_test),
            "rmse": np.sqrt(mean_squared_error(test.price, ridge_test)),
            "r2": r2_score(test.price, ridge_test),
            **{method: float(value) if np.isfinite(value) else None for method, value in correlations.items()},
        },
        "ordinal": classification_metrics(predicted),
        "ridgeRule": classification_metrics(rule),
        "majority": classification_metrics(majority),
        "classMetrics": classification_report(
            actual, predicted, labels=[0, 1, 2], target_names=LABELS, output_dict=True, zero_division=0
        ),
        "confusion": confusion_matrix(actual, predicted, labels=[0, 1, 2]).tolist(),
    }

    def weights(pipeline):
        scaler, logistic = pipeline
        coefficient = logistic.coef_[0] / scaler.scale_
        return {
            "intercept": float(logistic.intercept_[0] - coefficient @ scaler.mean_),
            "weights": coefficient.tolist(),
        }

    return {
        "cutoffs": [weights(model) for model in ordinal],
        "priceFloor": PRICE_FLOOR,
        "metrics": metrics,
    }


def save_assessment(assessment, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(assessment, allow_nan=False), encoding="utf-8")
