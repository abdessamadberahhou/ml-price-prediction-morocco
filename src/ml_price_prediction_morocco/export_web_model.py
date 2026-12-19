"""Export a fitted Ridge pipeline's inference parameters for the hosting worker."""

import argparse
import json
from pathlib import Path

from .train import CATEGORICAL_FEATURES, FEATURE_LIMITS, NUMERICAL_FEATURES


def export_model(model_path, output_path):
    import joblib
    from sklearn.linear_model import Ridge

    pipeline = joblib.load(model_path)
    preprocessor, regressor = pipeline[0], pipeline[-1]
    if not isinstance(regressor, Ridge) or regressor.coef_.ndim != 1:
        raise ValueError("Expected the fitted single-target Ridge pipeline.")

    numeric_features = list(next(columns for name, _, columns in preprocessor.transformers_ if name == "num"))
    categorical_features = list(next(columns for name, _, columns in preprocessor.transformers_ if name == "cat"))
    if numeric_features != NUMERICAL_FEATURES or categorical_features != CATEGORICAL_FEATURES:
        raise ValueError("The pipeline's input features do not match the apartment form.")

    scaler = preprocessor.named_transformers_["num"][-1]
    encoder = preprocessor.named_transformers_["cat"][-1]
    if (
        len(scaler.mean_) != len(numeric_features)
        or encoder.drop is not None
        or encoder.min_frequency is not None
        or encoder.max_categories is not None
    ):
        raise ValueError("The pipeline uses a different encoding from the notebook.")

    numeric_slice = preprocessor.output_indices_["num"]
    if numeric_slice.stop - numeric_slice.start != len(numeric_features):
        raise ValueError("The numeric weights do not match the apartment form.")
    numeric = {}
    for feature, weight, mean, scale in zip(
        numeric_features, regressor.coef_[numeric_slice], scaler.mean_, scaler.scale_
    ):
        numeric[feature] = {
            "weight": float(weight),
            "mean": float(mean),
            "scale": float(scale),
            "range": FEATURE_LIMITS[feature],
        }

    category_slice = preprocessor.output_indices_["cat"]
    index = category_slice.start
    categorical = {}
    for feature, labels in zip(categorical_features, encoder.categories_):
        categorical[feature] = {
            str(label).lower(): float(weight)
            for label, weight in zip(labels, regressor.coef_[index:index + len(labels)])
        }
        index += len(labels)
    if index != category_slice.stop:
        raise ValueError("The one-hot weights do not match the encoder categories.")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps({
        "intercept": float(regressor.intercept_),
        "numeric": numeric,
        "categorical": categorical,
    }, allow_nan=False), encoding="utf-8")
    print(f"Exported Ridge inference parameters to {output_path}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, default=Path("outputs/ridge_estimator.joblib"))
    parser.add_argument("--output", type=Path, default=Path("outputs/ridge_worker.json"))
    args = parser.parse_args()
    export_model(args.model, args.output)


if __name__ == "__main__":
    main()
