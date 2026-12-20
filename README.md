# Darvalue Market

[Market](https://abdessamadberahhou.github.io/ml-price-prediction-morocco/) estimates Moroccan apartment asking prices using histogram gradient boosting and can compare the estimate with a seller’s asking price. The amounts are in Moroccan dirhams (MAD).

## Train the models

Place the original listings CSV at `data/scraped_sales_listings.csv`. With Python 3.13 and uv:

```sh
uv sync
uv run python -m ml_price_prediction_morocco.train
uv run python -m ml_price_prediction_morocco.export_web_model
uv run python -m ml_price_prediction_morocco.train_hgb
```

The [regression notebook](exam_prix_immobilier.ipynb) documents the data cleaning, feature correlations, and evaluation.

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
