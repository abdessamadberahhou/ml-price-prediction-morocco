# Listings scraper

A command-line tool, written in Go, that collects Moroccan property sale listings and merges them into `data/scraped_sales_listings.csv`, the dataset the price models train on.

## Origin and purpose

This scraper existed before this exam. Hisham Hadraoui wrote it for an earlier, separate property application and collected the dataset in `data/` with it, so the data was already in hand when the project started. He then added the scraper to this project for the exam, for educational purposes. It shows how the training data was gathered and lets anyone refresh or extend it.

These changes turned it from a production service into a standalone research tool:

- **Removed:** the database layer, HTTP server, completion webhook, scheduling queue and price-history tracking, plus every reference to the original application.
- **Changed:** results are written to the same CSV schema the training scripts in `src/ml_price_prediction_morocco` read. The parsing rules that produced the original data are kept, so new rows stay comparable with the existing ones.
- **Added:** a command-line interface, a package layout and unit tests.

The data cleaning, modelling and web application built on this dataset are described in the [project README](../README.md).

## Usage

Go 1.24 or later is needed. The tool uses only the standard library, so there's nothing to install. From this folder:

```sh
go run ./cmd/scraper scrape                              # apartments, 30 cities, 3 pages each
go run ./cmd/scraper scrape -cities casablanca,rabat -pages 10
go run ./cmd/scraper scrape -types apartment,villa -out /tmp/listings.csv
go test ./...
```

| Flag | Default | Meaning |
|---|---|---|
| `-cities` | 30 major cities | Comma-separated city names, e.g. `casablanca,kénitra` |
| `-types` | `apartment` | Property types to keep. The model uses only `apartment` |
| `-sources` | `mubawab` | `mubawab`, `avito`, or both |
| `-pages` | `3` | Maximum result pages per city and type (about 35 listings a page) |
| `-out` | `../data/scraped_sales_listings.csv` | CSV to merge into |
| `-delay` | `800ms` | Minimum pause between requests |

Rows are matched on `listing_url`, the same key the training scripts deduplicate on. A listing scraped again is updated in place and keeps its original `first_seen_at`. The file is saved atomically after each city, so stopping a long run keeps the progress made so far.

## Layout

```
cmd/scraper/            command-line entry point: flags, orchestration
internal/listing/       the Listing record, city slugs and aliases, shared helpers
internal/fetch/         HTTP client with random delays and retry with backoff
internal/source/mubawab parser for mubawab.ma result pages (HTML)
internal/source/avito   parser for avito.ma result pages (embedded Next.js JSON)
internal/dataset/       load, merge and atomically save the listings CSV
```

Each site package exposes a single function, `Scrape(client, cities, types, maxPages, sink)`. Supporting another site means adding a package with the same shape.

## How the data is extracted

| Field | Mubawab | Avito |
|---|---|---|
| price, surface | price tag, `m²` text | `price.value`, "Surface totale" |
| rooms, bedrooms, bathrooms | "Pièces", "Chambres", "Salles de bains" | listing parameters; rooms = bedrooms + 1 when missing |
| city | requested city | "City, District" location string; URL city segment as fallback |
| district | first part of the location line | second part of the location string |
| property type | URL filter | the listing's own URL category, refined by title keywords (villa, riad, duplex) |
| floor, condition | feature badges and title (French ordinals, "rez-de-chaussée", "bon état") | "Étage" parameter; new builds marked `sur_plan` |

City spellings that refer to the same place are merged into one slug (for example `errahma` and `tamaris` become `dar-bouazza`), so the model's `city_slug` feature doesn't split one market in two. Listings without a price ("prix à consulter") or with a surface under 10 m² are skipped.

## Limitations and responsible use

- **Avito may block automated clients.** About three quarters of the existing dataset came from Avito, collected by the original application through December 2026. From a typical machine, Avito's Cloudflare protection now answers this tool with HTTP 403, and the tool logs that and moves on. This version deliberately doesn't try to get around it, so collection defaults to Mubawab.
- **The parsers depend on each site's current markup.** If a site changes its pages, the unit tests still pass, because they use fixed sample pages. A live run then returns zero rows for that site, which signals that the parser needs updating.
- **Be polite.** Requests are spaced by a random delay of at least `-delay`. Use the tool for coursework and research at a modest volume, and respect each site's terms of use. The listings belong to the people who posted them.
