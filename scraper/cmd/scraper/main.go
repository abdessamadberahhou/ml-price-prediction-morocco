// Command scraper collects Moroccan property sale listings from Mubawab and
// Avito into the CSV that the price model is trained on.
package main

import (
	"ml-price-prediction-morocco/scraper/internal/dataset"
	"ml-price-prediction-morocco/scraper/internal/fetch"
	"ml-price-prediction-morocco/scraper/internal/listing"
	"ml-price-prediction-morocco/scraper/internal/source/avito"
	"ml-price-prediction-morocco/scraper/internal/source/mubawab"

	"flag"
	"fmt"
	"log"
	"os"
	"slices"
	"strings"
	"time"
)

const usage = `Usage: go run ./cmd/scraper scrape [flags]

Scrapes sale listings from mubawab.ma (and optionally avito.ma) and merges them into the
training CSV (default ../data/scraped_sales_listings.csv). Rows already in
the file are kept; a listing scraped again is updated in place.

Flags:
`

func main() {
	log.SetFlags(log.Ltime)
	fl := flag.NewFlagSet("scrape", flag.ExitOnError)
	fl.Usage = func() {
		fmt.Fprint(os.Stderr, usage)
		fl.PrintDefaults()
	}
	cities := fl.String("cities", "", "comma-separated cities, e.g. casablanca,rabat (default: 30 major cities)")
	types := fl.String("types", "apartment", "comma-separated property types: apartment,house,villa,riad,duplex,land,commercial,office,farm,other")
	sources := fl.String("sources", "mubawab", "comma-separated sites to scrape: mubawab,avito")
	pages := fl.Int("pages", 3, "maximum result pages per city and type (about 35 listings each)")
	out := fl.String("out", "../data/scraped_sales_listings.csv", "CSV file to merge listings into")
	delay := fl.Duration("delay", 800*time.Millisecond, "minimum wait between requests")
	if len(os.Args) < 2 || os.Args[1] != "scrape" {
		fl.Usage()
		os.Exit(2)
	}
	fl.Parse(os.Args[2:])

	cityList := listing.DefaultCities
	if *cities != "" {
		cityList = splitList(*cities)
	}
	typeSet := map[string]bool{}
	for _, t := range splitList(*types) {
		typeSet[t] = true
	}
	srcList := splitList(*sources)

	data, err := dataset.Load(*out)
	if err != nil {
		log.Fatalf("read %s: %v", *out, err)
	}
	before := data.Len()

	start := time.Now()
	c := fetch.New(*delay, 3*(*delay+time.Millisecond))
	scraped := 0
	// Save after every city, so a long run that is stopped keeps its progress.
	emit := func(rows []listing.Listing) {
		if len(rows) == 0 {
			return
		}
		scraped += data.Add(rows, typeSet, start)
		if err := data.Save(*out); err != nil {
			log.Fatalf("write %s: %v", *out, err)
		}
	}

	if slices.Contains(srcList, "mubawab") {
		mubawabCities := cityList
		if *cities == "" {
			mubawabCities = append(slices.Clone(cityList), mubawab.ExtraCities...)
		}
		mubawab.Scrape(c, mubawabCities, typeSet, *pages, emit)
	}
	if slices.Contains(srcList, "avito") {
		avito.Scrape(c, cityList, typeSet, *pages, emit)
	}

	log.Printf("done in %s: %d listings scraped, %d new, %d rows in %s",
		time.Since(start).Round(time.Second), scraped, data.Len()-before, data.Len(), *out)
}

func splitList(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(strings.ToLower(p)); p != "" {
			out = append(out, p)
		}
	}
	return out
}
