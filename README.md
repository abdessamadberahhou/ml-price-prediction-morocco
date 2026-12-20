# Darvalue

Darvalue is a React interface for estimating apartment asking prices in Morocco. The [project notebook](exam_prix_immobilier.ipynb) documents the data cleaning, evaluation, and Ridge model.

## Run the preview

From the repository root, with Node.js and Python installed:

```sh
npm --prefix web ci
npm --prefix web run build
PYTHONPATH=src python3 -m ml_price_prediction_morocco.web
```

Open [Darvalue](http://127.0.0.1:4173). Preview mode comes with three saved predictions from the notebook. Use **Try a saved example** to switch between them.

For frontend development, run `npm --prefix web run dev` with the Python server running on port 4173. Vite forwards prediction requests to that server.

## Enable custom predictions

Place the original listings CSV at `data/scraped_sales_listings.csv`. With Python 3.13 and uv:

```sh
uv sync
uv run python -m ml_price_prediction_morocco.train
uv run python -m ml_price_prediction_morocco.web
```

The training command applies the notebook's apartment filters and 80/20 split, fits Ridge with `alpha=1`, and saves the pipeline to `outputs/ridge_estimator.joblib`. Stop any running preview server before starting it with the trained model. The CSV and trained model are ignored by Git. Use the same Python environment for training and serving.

Prices are in Moroccan dirhams (MAD) and reflect listing asking prices.

## Package the hosted prediction service

After training, export the fitted Ridge parameters and build the React app. Package the assets and inference code into a Sites Worker:

```sh
uv run python -m ml_price_prediction_morocco.export_web_model
npm --prefix web run build
node web/scripts/build-sites-worker.mjs web/dist outputs/ridge_worker.json /tmp/darvalue-worker/dist/server/index.js
```

The worker serves the React app and handles estimates on the server. The training CSV stays local. Deploy the entry point through the existing Sites project with its Worker hosting manifest.

## Market Lens and price classification

The separate [classification notebook](classification_prix_immobilier.ipynb) builds proxy labels from comparable advertised prices, trains an ordinal logistic classifier, and reports held-out regression and classification metrics. Run its cells to write `outputs/price_assessment.json`. Set `DARVALUE_LISTINGS_CSV` if the listings CSV is outside the default `data/` path.

To run the classification interface locally, first train and export the Ridge model as above. Then build a Worker with the notebook's additional export:

```sh
npm --prefix web run build
node web/scripts/build-sites-worker.mjs web/dist outputs/ridge_worker.json /tmp/darvalue-market/index.mjs outputs/price_assessment.json
node web/scripts/preview-sites-worker.mjs /tmp/darvalue-market/index.mjs
```

Open [Market Lens](http://127.0.0.1:4180/market.html). The original estimator is available at the same origin. The classification metrics measure agreement with the comparable-listing labels.

## Updated price estimator

The [updated upstream notebook](exam_prix_immobilier.ipynb) compares Ridge with histogram gradient boosting after cleaning location labels.

The hosted estimator can run the notebook-selected model (histogram gradient boosting on log prices). Market Lens uses Ridge as the input to its trained ordinal classifier.

```sh
uv run python -m ml_price_prediction_morocco.train_hgb
npm --prefix web run build
DARVALUE_HGB_MODEL=outputs/hgb_worker.json DARVALUE_PAGES_ORIGIN=https://abdessamadberahhou.github.io \
  node web/scripts/build-sites-worker.mjs web/dist outputs/ridge_worker.json /tmp/darvalue-market/index.mjs outputs/price_assessment.json
```

Keep the same CSV and training split to compare the new export with the notebook. The workflow serves both pages on GitHub Pages, and the Worker runs the estimators.
