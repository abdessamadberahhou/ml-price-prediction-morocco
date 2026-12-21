// Package dataset reads and writes the listings CSV used for model training.
package dataset

import (
	"ml-price-prediction-morocco/scraper/internal/listing"

	"encoding/csv"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"time"
)

// Columns match data/scraped_sales_listings.csv, which the training
// scripts in src/ml_price_prediction_morocco read.
var Columns = []string{
	"source_id", "city_slug", "district_name", "property_type",
	"price", "surface", "price_m2", "rooms", "bedrooms", "bathrooms",
	"floor", "condition", "listing_url", "listing_title", "description",
	"source", "scraped_at", "first_seen_at",
}

// Dataset holds rows keyed by listing URL, which is also the key the
// training scripts deduplicate on. Columns of an existing file that are not
// in Columns are dropped on save.
type Dataset struct {
	rows  map[string]map[string]string
	order []string
}

func Load(path string) (*Dataset, error) {
	d := &Dataset{rows: map[string]map[string]string{}}
	f, err := os.Open(path)
	if errors.Is(err, fs.ErrNotExist) {
		return d, nil
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()

	records, err := csv.NewReader(f).ReadAll()
	if err != nil {
		return nil, err
	}
	if len(records) == 0 {
		return d, nil
	}
	header := records[0]
	for _, rec := range records[1:] {
		row := make(map[string]string, len(header))
		for i, col := range header {
			if i < len(rec) {
				row[col] = rec[i]
			}
		}
		d.put(row)
	}
	return d, nil
}

func (d *Dataset) put(row map[string]string) {
	key := row["listing_url"]
	if key == "" {
		key = row["source_id"]
	}
	if old, ok := d.rows[key]; ok {
		if first := old["first_seen_at"]; first != "" {
			row["first_seen_at"] = first
		}
	} else {
		d.order = append(d.order, key)
	}
	d.rows[key] = row
}

// Add merges listings of the wanted types; it returns how many were kept.
func (d *Dataset) Add(listings []listing.Listing, types map[string]bool, now time.Time) int {
	stamp := now.Format("2006-01-02 15:04:05")
	kept := 0
	for _, l := range listings {
		if !types[l.PropertyType] {
			continue // a fallback page served another category
		}
		d.put(map[string]string{
			"source_id":     l.SourceID,
			"city_slug":     l.CitySlug,
			"district_name": l.DistrictName,
			"property_type": l.PropertyType,
			"price":         strconv.Itoa(l.Price),
			"surface":       strconv.Itoa(l.Surface),
			"price_m2":      strconv.Itoa(l.PriceM2),
			"rooms":         optInt(l.Rooms),
			"bedrooms":      optInt(l.Bedrooms),
			"bathrooms":     optInt(l.Bathrooms),
			"floor":         optInt(l.Floor),
			"condition":     l.Condition,
			"listing_url":   l.ListingURL,
			"listing_title": l.ListingTitle,
			"description":   l.Description,
			"source":        strconv.Itoa(l.Source),
			"scraped_at":    stamp,
			"first_seen_at": stamp,
		})
		kept++
	}
	return kept
}

// Save writes the file atomically, so an interrupted run never leaves a
// half-written CSV behind.
func (d *Dataset) Save(path string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".listings-*.csv")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())

	w := csv.NewWriter(tmp)
	w.Write(Columns)
	for _, key := range d.order {
		row := d.rows[key]
		rec := make([]string, len(Columns))
		for i, col := range Columns {
			rec[i] = row[col]
		}
		w.Write(rec)
	}
	w.Flush()
	if err := w.Error(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

func optInt(p *int) string {
	if p == nil {
		return ""
	}
	return strconv.Itoa(*p)
}

// Len returns the number of rows.
func (d *Dataset) Len() int { return len(d.order) }
