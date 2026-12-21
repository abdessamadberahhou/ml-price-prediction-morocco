package dataset

import (
	"ml-price-prediction-morocco/scraper/internal/listing"
	"path/filepath"
	"testing"
	"time"
)

func TestDatasetMergeKeepsFirstSeen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "listings.csv")
	types := map[string]bool{"apartment": true}
	l := listing.Listing{SourceID: "mubawab_1", CitySlug: "rabat", PropertyType: "apartment",
		Price: 1000000, Surface: 80, ListingURL: "https://example.test/1", Source: listing.SourceMubawab}

	d, _ := Load(path)
	day1 := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	d.Add([]listing.Listing{l, {PropertyType: "land", ListingURL: "https://example.test/2"}}, types, day1)
	if err := d.Save(path); err != nil {
		t.Fatal(err)
	}

	l.Price = 950000
	d, _ = Load(path)
	d.Add([]listing.Listing{l}, types, day1.AddDate(0, 0, 7))
	if err := d.Save(path); err != nil {
		t.Fatal(err)
	}

	d, _ = Load(path)
	if len(d.order) != 1 {
		t.Fatalf("%d rows, want 1 (land must be filtered, duplicate merged)", len(d.order))
	}
	row := d.rows["https://example.test/1"]
	if row["price"] != "950000" || row["first_seen_at"] != "2026-01-01 00:00:00" || row["scraped_at"] != "2026-01-08 00:00:00" {
		t.Errorf("row = %v", row)
	}
}
