"""Build the notebook's selected Ridge pipeline for the web estimator."""

import argparse
from pathlib import Path

NUMERICAL_FEATURES = ["surface", "rooms", "bedrooms", "bathrooms"]
CATEGORICAL_FEATURES = ["city_slug", "district_name"]
FEATURES = NUMERICAL_FEATURES + CATEGORICAL_FEATURES
FEATURE_LIMITS = {
    "surface": (15, 500),
    "rooms": (1, 10),
    "bedrooms": (0, 8),
    "bathrooms": (1, 6),
}


def load_listings(csv_path, extra_columns=()):
    import pandas as pd

    raw = pd.read_csv(csv_path, low_memory=False)
    apartments = raw.loc[raw["property_type"].eq("apartment")]
    apartments = apartments.drop_duplicates(subset="listing_url")
    apartments = apartments.drop_duplicates(subset=["price", *FEATURES])
    usable = (
        apartments["price"].between(100_000, 20_000_000)
        & apartments["surface"].between(*FEATURE_LIMITS["surface"])
        & apartments["price"].div(apartments["surface"]).between(1000, 60_000)
    )
    cleaned = apartments.loc[usable, ["price", *FEATURES, *extra_columns]].copy()
    if len(cleaned) < 2:
        raise ValueError("The CSV must contain at least two eligible apartment listings.")

    for feature in NUMERICAL_FEATURES[1:]:
        cleaned[feature] = cleaned[feature].where(
            cleaned[feature].between(*FEATURE_LIMITS[feature])
        )

    return cleaned


def make_ridge():
    from sklearn.compose import ColumnTransformer
    from sklearn.impute import SimpleImputer
    from sklearn.linear_model import Ridge
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import OneHotEncoder, StandardScaler

    preprocessor = ColumnTransformer([
        ("num", make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), NUMERICAL_FEATURES),
        (
            "cat",
            make_pipeline(
                SimpleImputer(strategy="constant", fill_value="unknown"),
                OneHotEncoder(handle_unknown="ignore"),
            ),
            CATEGORICAL_FEATURES,
        ),
    ])
    return make_pipeline(preprocessor, Ridge(alpha=1))


def train(csv_path, model_path):
    import joblib
    from sklearn.model_selection import train_test_split

    cleaned = load_listings(csv_path)
    x_train, _, y_train, _ = train_test_split(
        cleaned[FEATURES], cleaned["price"], test_size=0.2, random_state=42
    )
    model = make_ridge()
    model.fit(x_train, y_train)
    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, model_path)
    print(f"Saved {model_path} (trained on {len(x_train):,} apartments).")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, default=Path("data/scraped_sales_listings.csv"))
    parser.add_argument("--output", type=Path, default=Path("outputs/ridge_estimator.joblib"))
    args = parser.parse_args()
    if not args.csv.is_file():
        parser.error(f"Listing CSV missing: {args.csv}")
    train(args.csv, args.output)


if __name__ == "__main__":
    main()
