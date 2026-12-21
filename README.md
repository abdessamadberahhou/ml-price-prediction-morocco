# Darvalue Market

[Market](https://abdessamadberahhou.github.io/ml-price-prediction-morocco/) estimates Moroccan apartment asking prices using histogram gradient boosting and can compare the estimate with a seller’s asking price. The amounts are in Moroccan dirhams (MAD).

## Dataset

`data/scraped_sales_listings.csv.zip` holds 203,930 sale listings of Moroccan properties from Mubawab and Avito, collected between January and December 2026. It covers apartments, land, commercial units, villas, offices and other types. After cleaning (apartments only, duplicates removed, implausible prices and surfaces filtered out), 72,467 apartments remain for training.

Each row has the city, district, property type, asking price in MAD, surface in m², price per m², rooms, bedrooms, bathrooms, floor, condition, title, description, source and scrape dates. Before publication, three columns from the database the data was exported from were dropped, and sellers' phone numbers in titles and descriptions were replaced with `[phone]`. [`prepare_dataset`](src/ml_price_prediction_morocco/prepare_dataset.py) reproduces that step from the raw export.

The scraper that collected the data predates this exam and was added to the project for it. Its code, extraction rules and limitations are in [`scraper/`](scraper/README.md).

## Train the models

Unzip the dataset so the training scripts find it at `data/scraped_sales_listings.csv`:

```sh
unzip data/scraped_sales_listings.csv.zip -d data/
```

Then, with Python 3.13 and uv:

```sh
uv sync
uv run python -m ml_price_prediction_morocco.train
uv run python -m ml_price_prediction_morocco.export_web_model
uv run python -m ml_price_prediction_morocco.train_hgb
```

The [regression notebook](exam_prix_immobilier.ipynb) documents the data cleaning, feature correlations, and evaluation.

## Refresh the data

The Go scraper in [`scraper/`](scraper/README.md) adds new listings to the same CSV, in the schema the training scripts expect. It needs Go 1.24 or later and nothing else:

```sh
cd scraper
go run ./cmd/scraper scrape -cities casablanca,rabat -pages 5
go test ./...
```

## Run Market locally

With Node.js installed, build the frontend and package the inference Worker:

```sh
npm --prefix web ci
npm --prefix web run build
DARVALUE_HGB_MODEL=outputs/hgb_worker.json node web/scripts/build-sites-worker.mjs web/dist outputs/ridge_worker.json /tmp/darvalue-market/index.mjs
node web/scripts/preview-sites-worker.mjs /tmp/darvalue-market/index.mjs
```

Open [Market](http://127.0.0.1:4180/). For frontend development, run `npm --prefix web run dev` while the Worker preview is running. Vite forwards the API requests to port 4180.

## Deploy

GitHub Actions builds and publishes the frontend. Both the site homepage and `market.html` serve Market. The prediction Worker serves the API. When packaging the production Worker for GitHub Pages, set `DARVALUE_PAGES_ORIGIN=https://abdessamadberahhou.github.io` to allow requests from that origin.
