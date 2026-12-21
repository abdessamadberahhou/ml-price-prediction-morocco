// Package avito scrapes sale listings from avito.ma.
package avito

import (
	"ml-price-prediction-morocco/scraper/internal/fetch"
	"ml-price-prediction-morocco/scraper/internal/listing"

	"encoding/json"
	"log"
	"math"
	"regexp"
	"strconv"
	"strings"
)

type avitoCategory struct {
	propertyType string
	slug         string
}

// avitoCategories are the listing categories crawled on Avito.
var avitoCategories = []avitoCategory{
	{"apartment", "appartements"},
	{"house", "maisons_et_villas"},
	{"land", "terrains_et_fermes"},
	{"commercial", "magasins_et_commerces"},
	{"commercial", "magasins_commerces_et_locaux_industriels"},
	{"office", "bureaux_et_plateaux"},
}

// avitoCategoryTypes maps every real-estate category slug found in Avito
// listing URLs to a property type, including ones not crawled directly.
// Avito's fallback pages mix categories, so each listing's type comes from
// its own URL, not from the page being crawled.
var avitoCategoryTypes = map[string]string{
	"appartements":          "apartment",
	"maisons_et_villas":     "house",
	"maisons":               "house",
	"villas_et_riads":       "house",
	"terrains_et_fermes":    "land",
	"magasins_et_commerces": "commercial",
	"magasins_commerces_et_locaux_industriels": "commercial",
	"local":               "commercial",
	"bureaux_et_plateaux": "office",
	"bureaux":             "office",
	"autre_immobilier":    "other",
}

// Avito URL city segments that are UI buckets, not places.
var avitoPlaceholderCities = map[string]bool{"autre-secteur": true, "toute-la-ville": true}

const avitoPageSize = 38

var (
	reNextData      = regexp.MustCompile(`(?s)<script id="__NEXT_DATA__" type="application/json">(.*?)</script>`)
	reCityNumSuffix = regexp.MustCompile(`-\d+$`) // "safi-1" -> "safi"
)

// Scrape scrapes every city × category and passes each city's listings to emit.
func Scrape(c *fetch.Client, cities []string, types map[string]bool, maxPages int, emit listing.Sink) {
	for _, city := range cities {
		var rows []listing.Listing
		for _, cat := range avitoCategories {
			if !types[cat.propertyType] {
				continue
			}
			log.Printf("[avito] %s / %s", city, cat.slug)
			rows = append(rows, avitoCityCategory(c, city, cat, maxPages)...)
		}
		emit(rows)
	}
}

func avitoCityCategory(c *fetch.Client, city string, cat avitoCategory, maxPages int) []listing.Listing {
	slug := listing.Slugify(city)
	citySlug := listing.CanonicalCity(slug)
	baseURL := "https://www.avito.ma/fr/" + slug + "/" + cat.slug + "-à_vendre"

	var rows []listing.Listing
	for page := 1; page <= maxPages; page++ {
		body, err := c.Get(baseURL + "?o=" + strconv.Itoa(page) + "&has_price=true")
		if err != nil {
			if page == 1 {
				log.Printf("[avito] %s / %s: %v (Avito rejects automated clients; see README)", city, cat.slug, err)
			}
			break
		}
		data := avitoNextData(body)
		if data == nil {
			break
		}
		if page == 1 {
			if total := avitoTotal(data); total > 0 {
				maxPages = min(maxPages, int(math.Ceil(float64(total)/avitoPageSize)))
			}
		}

		pageRows := parseAvitoItems(data, citySlug, cat.propertyType)
		if len(pageRows) == 0 {
			break
		}
		rows = append(rows, pageRows...)
		log.Printf("[avito] %s / %s page %d: %d listings", city, cat.slug, page, len(pageRows))

		// For small cities Avito answers with a nationwide page instead of a
		// 404. If none of page 1 is in the requested city, stop.
		if page == 1 && !anyInCity(pageRows, citySlug) {
			log.Printf("[avito] %s / %s: nationwide fallback page, stopping", city, cat.slug)
			break
		}
	}
	return rows
}

func anyInCity(rows []listing.Listing, citySlug string) bool {
	for _, r := range rows {
		if r.CitySlug == citySlug {
			return true
		}
	}
	return false
}

// avitoNextData returns props.pageProps from the page's embedded __NEXT_DATA__ JSON.
func avitoNextData(html string) map[string]any {
	m := reNextData.FindStringSubmatch(html)
	if m == nil {
		return nil
	}
	var root map[string]any
	if json.Unmarshal([]byte(m[1]), &root) != nil {
		return nil
	}
	props, _ := root["props"].(map[string]any)
	pageProps, _ := props["pageProps"].(map[string]any)
	return pageProps
}

// avitoTotal reads componentProps.ads.totalListingAds.
func avitoTotal(pageProps map[string]any) int {
	comp, _ := pageProps["componentProps"].(map[string]any)
	ads, _ := comp["ads"].(map[string]any)
	v, _ := ads["totalListingAds"].(float64)
	return int(v)
}

func parseAvitoItems(pageProps map[string]any, citySlug, defaultType string) []listing.Listing {
	var rows []listing.Listing
	for _, raw := range findListings(pageProps) {
		item, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		if t, _ := item["type"].(string); t == "ad" {
			continue // sponsored slot
		}
		if _, ok := item["price"].(map[string]any); !ok || item["id"] == nil {
			continue
		}
		if l := parseAvitoItem(item, citySlug, defaultType); l != nil && l.Price > 0 {
			rows = append(rows, *l)
		}
	}
	return rows
}

func parseAvitoItem(item map[string]any, citySlug, defaultType string) *listing.Listing {
	l := &listing.Listing{CitySlug: citySlug, Source: listing.SourceAvito}

	switch v := item["id"].(type) {
	case float64:
		l.SourceID = "avito_" + strconv.FormatInt(int64(v), 10)
	case string:
		l.SourceID = "avito_" + v
	default:
		return nil
	}

	l.ListingURL, _ = item["href"].(string)
	newBuild := strings.Contains(l.ListingURL, "immoneuf.avito.ma")

	// Fallback pages can contain non-real-estate items; drop any whose URL
	// category is unknown. immoneuf.avito.ma uses another URL scheme.
	urlCity, urlCategory := avitoURLSegments(l.ListingURL)
	urlType, knownCategory := avitoCategoryTypes[urlCategory]
	if !newBuild && !knownCategory {
		return nil
	}

	l.ListingTitle, _ = item["subject"].(string)

	if price, ok := item["price"].(map[string]any); ok {
		switch v := price["value"].(type) {
		case float64:
			l.Price = int(v)
		case string:
			l.Price, _ = strconv.Atoi(listing.NonDigits.ReplaceAllString(v, ""))
		}
	}

	params := avitoParams(item)
	l.Surface = params.int("Surface totale", "Superficie")
	if v := params.int("Chambres"); v > 0 {
		l.Bedrooms = listing.IntPtr(v)
	}
	if v := params.int("Salle de bain", "Nombre de salles de bain"); v > 0 {
		l.Bathrooms = listing.IntPtr(v)
	}
	if v := params.int("Nombre de pièces"); v > 0 {
		l.Rooms = listing.IntPtr(v)
	} else if l.Bedrooms != nil {
		l.Rooms = listing.IntPtr(*l.Bedrooms + 1) // bedrooms + living room
	}
	if v, ok := params.lookup("Étage"); ok && v != "0" {
		if n, err := strconv.Atoi(v); err == nil {
			l.Floor = listing.IntPtr(n)
		}
	}

	// Location is "City, District". The real city comes from here because
	// Avito's fallback pages serve listings from other cities.
	cityFromLocation := false
	switch loc := item["location"].(type) {
	case string:
		if parts := strings.SplitN(loc, ",", 2); len(parts) == 2 {
			l.DistrictName = strings.TrimSpace(parts[1])
			if city := strings.TrimSpace(parts[0]); city != "" {
				l.CitySlug = listing.CanonicalCity(listing.Slugify(city))
				cityFromLocation = true
			}
		}
	case map[string]any:
		if d, ok := loc["district"].(map[string]any); ok {
			l.DistrictName, _ = d["name"].(string)
		}
	}
	if !cityFromLocation {
		if slug := avitoCityFromURL(urlCity); slug != "" {
			l.CitySlug = listing.CanonicalCity(slug)
		}
	}

	for _, key := range []string{"body", "description", "teaser"} {
		if v, ok := item[key].(string); ok && v != "" {
			l.Description = strings.TrimSpace(listing.StripTags(v))
			break
		}
	}

	if newBuild {
		l.Condition = "sur_plan"
	}

	baseType := defaultType
	if knownCategory {
		baseType = urlType
	}
	l.PropertyType = refineAvitoType(l.ListingTitle, baseType)

	if l.Price > 0 && l.Surface > 0 {
		l.PriceM2 = int(math.Round(float64(l.Price) / float64(l.Surface)))
	}
	return l
}

// findListings searches the JSON tree for an "items" or "ads" array whose
// elements look like listings. Avito nests it as componentProps.ads.ads.
func findListings(v any) []any {
	m, ok := v.(map[string]any)
	if !ok {
		return nil
	}
	for key, val := range m {
		if key == "items" || key == "ads" {
			if arr, ok := val.([]any); ok && len(arr) > 0 {
				if first, ok := arr[0].(map[string]any); ok {
					_, hasPrice := first["price"]
					_, hasSubject := first["subject"]
					if hasPrice || hasSubject {
						return arr
					}
				}
			}
		}
		if found := findListings(val); found != nil {
			return found
		}
	}
	return nil
}

type avitoParamList []any

func avitoParams(item map[string]any) avitoParamList {
	params, _ := item["params"].(map[string]any)
	sec, _ := params["secondary"].([]any)
	return sec
}

func (p avitoParamList) lookup(label string) (string, bool) {
	for _, raw := range p {
		param, _ := raw.(map[string]any)
		if l, _ := param["label"].(string); l == label {
			switch v := param["value"].(type) {
			case string:
				return v, true
			case float64:
				return strconv.FormatInt(int64(v), 10), true
			}
			return "", true
		}
	}
	return "", false
}

// int returns the first label that holds a positive integer, else 0.
func (p avitoParamList) int(labels ...string) int {
	for _, label := range labels {
		if v, ok := p.lookup(label); ok {
			if n, err := strconv.Atoi(v); err == nil && n > 0 {
				return n
			}
		}
	}
	return 0
}

func refineAvitoType(title, baseType string) string {
	t := strings.ToLower(title)
	switch {
	case strings.Contains(t, "villa"):
		return "villa"
	case strings.Contains(t, "riad"):
		return "riad"
	case strings.Contains(t, "ferme") || strings.Contains(t, "farm"):
		return "farm"
	case strings.Contains(t, "duplex"):
		return "duplex"
	case strings.Contains(t, "studio"):
		return "apartment"
	}
	return baseType
}

// avitoURLSegments splits ".../fr/safi_1/terrains_et_fermes/..." into ("safi_1", "terrains_et_fermes").
func avitoURLSegments(url string) (city, category string) {
	const marker = "/fr/"
	i := strings.Index(url, marker)
	if i == -1 {
		return "", ""
	}
	parts := strings.SplitN(url[i+len(marker):], "/", 3)
	if len(parts) >= 1 {
		city = parts[0]
	}
	if len(parts) >= 2 {
		category = parts[1]
	}
	return city, category
}

func avitoCityFromURL(seg string) string {
	if seg == "" {
		return ""
	}
	slug := strings.Trim(reCityNumSuffix.ReplaceAllString(listing.Slugify(seg), ""), "-")
	if slug == "" || avitoPlaceholderCities[slug] {
		return ""
	}
	return slug
}
