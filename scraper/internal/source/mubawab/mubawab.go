// Package mubawab scrapes sale listings from mubawab.ma.
package mubawab

import (
	"ml-price-prediction-morocco/scraper/internal/fetch"
	"ml-price-prediction-morocco/scraper/internal/listing"

	"log"
	"math"
	"regexp"
	"strconv"
	"strings"
)

// mubawabTypes are the property types Mubawab exposes as URL filters.
var mubawabTypes = []string{
	"apartment", "commercial", "farm", "house", "land", "office", "other", "riad", "villa",
}

// ExtraCities are city slugs that exist only on Mubawab; folded by cityAliases.
var ExtraCities = []string{"errahma", "sidi-rahal-chatai"}

const mubawabPageSize = 35

var (
	reMListingBox = regexp.MustCompile(`(?s)<div class="listingBox[^>]*>(.*?)</a>\s*</div>\s*</div>\s*</div>`)
	reMTitleURL   = regexp.MustCompile(`(?s)<h2 class="listingTit[^>]*>\s*<a\s+(?:[^>]*\s+)?href="([^"]*)"[^>]*>(.*?)</a>`)
	reMPrice      = regexp.MustCompile(`(?s)<span class="priceTag[^>]*>(.*?)</span>`)
	reMSurface    = regexp.MustCompile(`(\d+)\s*m²`)
	reMRooms      = regexp.MustCompile(`(\d+)\s*Pièces`)
	reMBedrooms   = regexp.MustCompile(`(\d+)\s*Chambres`)
	reMBathrooms  = regexp.MustCompile(`(\d+)\s*Salles de bains`)
	reMLocation   = regexp.MustCompile(`(?s)<span class="listingH3">\s*<i class="icon-location"></i>\s*(.*?)\s*</span>`)
	reMFeature    = regexp.MustCompile(`(?s)<div class="adFeature">.*?<span[^>]*>(.*?)</span>`)
	reMListingID  = regexp.MustCompile(`/p?a/(\d+)/`)
	reMTotal      = regexp.MustCompile(`id="numResults">\s*(\d+)\s*résultats</span>`)
	reMPagination = regexp.MustCompile(`immobilier-a-vendre-all(:|$)`)

	reFloorAfterWord  = regexp.MustCompile(`(?i)[eé]tage\s+(\d+)`)
	reFloorOrdinalPre = regexp.MustCompile(`(?i)(\d+)\s*(?:i?[eèé][rm]?e?|er?)\s+[eé]tage`)
	reFloorAuN        = regexp.MustCompile(`(?i)\bau\s+(\d+)\s*(?:i?[eèé][rm]?e?|er?)`)
)

var spelledFloors = map[string]int{
	"premier": 1, "première": 1, "deuxième": 2, "troisième": 3,
	"quatrième": 4, "cinquième": 5, "sixième": 6, "septième": 7,
	"huitième": 8, "neuvième": 9, "dixième": 10,
}

// Scrape scrapes every city × type and passes each city's listings to emit.
func Scrape(c *fetch.Client, cities []string, types map[string]bool, maxPages int, emit listing.Sink) {
	for _, city := range cities {
		var rows []listing.Listing
		for _, t := range mubawabTypes {
			if !types[t] {
				continue
			}
			log.Printf("[mubawab] %s / %s", city, t)
			rows = append(rows, mubawabCityType(c, city, t, maxPages)...)
		}
		emit(rows)
	}
}

func mubawabCityType(c *fetch.Client, city, propertyType string, maxPages int) []listing.Listing {
	slug := listing.Slugify(city)
	citySlug := listing.CanonicalCity(slug)
	filter := "immobilier-a-vendre-all:sc:" + propertyType + "-sale"

	// ct/ works for most cities; some only answer on st/.
	var baseURL, html string
	for _, prefix := range []string{"ct", "st"} {
		u := "https://www.mubawab.ma/fr/" + prefix + "/" + slug + "/" + filter
		if body, err := c.Get(u); err == nil {
			baseURL, html = u, body
			break
		}
	}
	if baseURL == "" {
		return nil
	}

	rows := parseMubawabPage(html, citySlug, propertyType)
	if m := reMTotal.FindStringSubmatch(html); m != nil {
		if total, _ := strconv.Atoi(m[1]); total > 0 {
			maxPages = min(maxPages, int(math.Ceil(float64(total)/mubawabPageSize)))
		}
	}

	for page := 2; page <= maxPages; page++ {
		body, err := c.Get(mubawabPageURL(baseURL, page))
		if err != nil || strings.Contains(body, "Désolé! Aucun résultat ne") {
			break
		}
		pageRows := parseMubawabPage(body, citySlug, propertyType)
		if len(pageRows) == 0 {
			break
		}
		rows = append(rows, pageRows...)
		log.Printf("[mubawab] %s / %s page %d: %d listings", city, propertyType, page, len(pageRows))
	}
	return rows
}

func mubawabPageURL(url string, page int) string {
	suffix := ":p:" + strconv.Itoa(page)
	return reMPagination.ReplaceAllStringFunc(url, func(match string) string {
		if strings.HasSuffix(match, ":") {
			return "immobilier-a-vendre-all" + suffix + ":"
		}
		return "immobilier-a-vendre-all" + suffix
	})
}

func parseMubawabPage(html, citySlug, propertyType string) []listing.Listing {
	var rows []listing.Listing
	for _, block := range reMListingBox.FindAllString(html, -1) {
		if l := parseMubawabListing(block, citySlug, propertyType); l != nil && l.Price > 0 && l.Surface > 10 {
			rows = append(rows, *l)
		}
	}
	return rows
}

func parseMubawabListing(block, citySlug, propertyType string) *listing.Listing {
	l := &listing.Listing{CitySlug: citySlug, PropertyType: propertyType, Source: listing.SourceMubawab}

	m := reMTitleURL.FindStringSubmatch(block)
	if m == nil {
		return nil
	}
	l.ListingURL = strings.TrimSpace(m[1])
	l.ListingTitle = strings.TrimSpace(listing.StripTags(m[2]))
	id := reMListingID.FindStringSubmatch(l.ListingURL)
	if id == nil {
		return nil
	}
	l.SourceID = "mubawab_" + id[1]

	if m := reMPrice.FindStringSubmatch(block); m != nil {
		text := listing.StripTags(m[1])
		if !strings.Contains(text, "consulter") && !strings.Contains(text, "demande") {
			l.Price, _ = strconv.Atoi(listing.NonDigits.ReplaceAllString(text, ""))
		}
	}

	if m := reMSurface.FindStringSubmatch(block); m != nil {
		l.Surface, _ = strconv.Atoi(m[1])
	} else if m := reMSurface.FindStringSubmatch(l.ListingTitle); m != nil {
		l.Surface, _ = strconv.Atoi(m[1])
	}

	l.Rooms = firstInt(reMRooms, block)
	l.Bedrooms = firstInt(reMBedrooms, block)
	l.Bathrooms = firstInt(reMBathrooms, block)

	// Location reads "District, City"; the district is the first part.
	if m := reMLocation.FindStringSubmatch(block); m != nil {
		loc := strings.TrimSpace(listing.StripTags(m[1]))
		l.DistrictName = strings.TrimSpace(strings.SplitN(loc, ",", 2)[0])
	}

	var features []string
	for _, fm := range reMFeature.FindAllStringSubmatch(block, -1) {
		if f := strings.TrimSpace(listing.StripTags(fm[1])); f != "" && f != "+ extras" {
			features = append(features, f)
		}
	}
	texts := append(features, l.ListingTitle)
	l.Floor = extractFloor(texts)
	l.Condition = extractCondition(texts)

	if l.Price > 0 && l.Surface > 0 {
		l.PriceM2 = int(math.Round(float64(l.Price) / float64(l.Surface)))
	}
	return l
}

func firstInt(re *regexp.Regexp, s string) *int {
	if m := re.FindStringSubmatch(s); m != nil {
		if v, err := strconv.Atoi(m[1]); err == nil {
			return listing.IntPtr(v)
		}
	}
	return nil
}

func extractFloor(texts []string) *int {
	for _, text := range texts {
		f := strings.ToLower(text)
		if strings.Contains(f, "rez-de-chaussée") || strings.Contains(f, "rez de chaussée") || strings.Contains(f, "rdc") {
			return listing.IntPtr(0)
		}
		for word, n := range spelledFloors {
			if strings.Contains(f, word) {
				return listing.IntPtr(n)
			}
		}
		for _, re := range []*regexp.Regexp{reFloorAfterWord, reFloorOrdinalPre, reFloorAuN} {
			if v := firstInt(re, text); v != nil {
				return v
			}
		}
	}
	return nil
}

func extractCondition(texts []string) string {
	for _, text := range texts {
		f := strings.ToLower(text)
		switch {
		case strings.Contains(f, "neuf") || strings.Contains(f, "nouvelle construction"):
			return "neuf"
		case strings.Contains(f, "bon état") || strings.Contains(f, "bon etat"):
			return "bon_etat"
		case strings.Contains(f, "à rénover") || strings.Contains(f, "a renover") || strings.Contains(f, "ancien"):
			return "ancien"
		}
	}
	return ""
}
