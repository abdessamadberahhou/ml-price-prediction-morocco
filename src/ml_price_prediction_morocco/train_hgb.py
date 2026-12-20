"""Train the upstream notebook's selected HGB model and export its trees."""

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer, TransformedTargetRegressor
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_absolute_percentage_error, mean_squared_error, median_absolute_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OrdinalEncoder

from .geography import ALIAS, REMPLISSAGE, clean_geography
from .train import NUMERICAL_FEATURES, load_listings

CATEGORICAL = ["city", "city_district"]


def train_hgb(csv_path):
    listings = clean_geography(load_listings(csv_path, ("source", "listing_url", "listing_title")))
    x = listings[NUMERICAL_FEATURES + CATEGORICAL]
    x_train, x_test, y_train, y_test = train_test_split(x, listings.price, test_size=.2, random_state=42)
    preprocessor = ColumnTransformer([
        ("num", "passthrough", NUMERICAL_FEATURES),
        ("cat", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=np.nan,
                               encoded_missing_value=np.nan, max_categories=250), CATEGORICAL),
    ])
    model = TransformedTargetRegressor(
        regressor=make_pipeline(preprocessor, HistGradientBoostingRegressor(
            categorical_features=[False] * len(NUMERICAL_FEATURES) + [True, True],
            learning_rate=.1, max_leaf_nodes=63, random_state=42)),
        func=np.log1p,
        inverse_func=np.expm1,
    ).fit(x_train, y_train)
    prediction = model.predict(x_test)
    metrics = {
        "mae": mean_absolute_error(y_test, prediction),
        "medianAbsoluteError": median_absolute_error(y_test, prediction),
        "rmse": np.sqrt(mean_squared_error(y_test, prediction)),
        "mape": mean_absolute_percentage_error(y_test, prediction),
        "r2": r2_score(y_test, prediction),
        "testRows": len(y_test),
    }
    return model, metrics


def export_trees(model, metrics):
    transformer, booster = model.regressor_
    outer = transformer.named_transformers_["cat"]
    inner = booster._preprocessor.named_transformers_["encoder"]
    categories = []
    for index, labels in enumerate(outer.categories_):
        # Map original labels through both fitted encoders. HGB places its
        # internally encoded categorical columns before the numerical columns.
        probe = pd.DataFrame({name: [outer.categories_[i][0]] * len(labels)
                              for i, name in enumerate(CATEGORICAL)})
        probe[CATEGORICAL[index]] = labels
        encoded = outer.transform(probe)[:, index]
        known = {float(value): pos for pos, value in enumerate(inner.categories_[index])
                 if np.isfinite(value)}
        categories.append({str(label): known[float(value)] for label, value in zip(labels, encoded)
                           if pd.notna(label) and np.isfinite(value) and float(value) in known})

    trees = []
    for (predictor,) in booster._predictors:
        nodes = []
        for node in predictor.nodes:
            if node["is_leaf"]:
                nodes.append([float(node["value"])])
                continue
            split = (predictor.raw_left_cat_bitsets[node["bitset_idx"]].tolist()
                     if node["is_categorical"] else float(np.clip(
                         node["num_threshold"], -np.finfo(float).max, np.finfo(float).max)))
            nodes.append([int(node["feature_idx"]), split, int(node["left"]), int(node["right"]),
                          bool(node["missing_go_to_left"])])
        trees.append(nodes)

    return {"baseline": float(booster._baseline_prediction.item()), "categories": categories,
            "numeric": NUMERICAL_FEATURES, "aliases": ALIAS, "missingDistricts": sorted(REMPLISSAGE),
            "trees": trees, "metrics": metrics}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, default=Path("data/scraped_sales_listings.csv"))
    parser.add_argument("--output", type=Path, default=Path("outputs/hgb_worker.json"))
    args = parser.parse_args()
    model, metrics = train_hgb(args.csv)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(export_trees(model, metrics), separators=(",", ":"), allow_nan=False),
                           encoding="utf-8")
    print(f"Exported {len(model.regressor_[-1]._predictors)} trees to {args.output}.")
    print(json.dumps(metrics))


if __name__ == "__main__":
    main()
