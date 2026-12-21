// Package listing defines the scraped listing record and the helpers that
// both site scrapers share.
package listing

import (
	"regexp"
	"strings"
	"unicode"
)

// Listing is one scraped sale listing. Its fields map one-to-one onto the
// columns of data/scraped_sales_listings.csv read by the training scripts.
type Listing struct {
	SourceID     string
	CitySlug     string
	DistrictName string
	PropertyType string
	Price        int
	Surface      int
	PriceM2      int
	Rooms        *int
	Bedrooms     *int
	Bathrooms    *int
	Floor        *int
	Condition    string
	ListingURL   string
	ListingTitle string
	Description  string
	Source       int // 1 = mubawab, 2 = avito
}

const (
	SourceMubawab = 1
	SourceAvito   = 2
)

var (
	reTag     = regexp.MustCompile(`<[^>]+>`)
	NonDigits = regexp.MustCompile(`[^\d]`)
)

func StripTags(html string) string {
	return reTag.ReplaceAllString(html, "")
}

func IntPtr(v int) *int { return &v }

// Slugify turns a city name into the hyphenated, accent-free slug both sites
// use in their URLs, e.g. "Kénitra" -> "kenitra", "Dar Bouazza" -> "dar-bouazza".
func Slugify(text string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(text) {
		switch {
		case strings.ContainsRune("àâä", r):
			b.WriteRune('a')
		case strings.ContainsRune("èéêë", r):
			b.WriteRune('e')
		case strings.ContainsRune("îï", r):
			b.WriteRune('i')
		case strings.ContainsRune("ôö", r):
			b.WriteRune('o')
		case strings.ContainsRune("ùûü", r):
			b.WriteRune('u')
		case r == 'ç':
			b.WriteRune('c')
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			b.WriteRune(r)
		default:
			b.WriteRune('-')
		}
	}
	s := b.String()
	for strings.Contains(s, "--") {
		s = strings.ReplaceAll(s, "--", "-")
	}
	s = strings.Trim(s, "-")
	if s == "" {
		return "n-a"
	}
	return s
}

// cityAliases folds duplicate or misspelled city slugs into one canonical slug,
// so the model's city_slug feature does not split one city into two.
var cityAliases = map[string]string{
	"errahma":           "dar-bouazza",
	"tamaris":           "dar-bouazza",
	"sidi-rahal-chatai": "sidi-rahhal",
	"sidi-rahal":        "sidi-rahhal",
	"skhirat":           "skhirate",
}

func CanonicalCity(slug string) string {
	if c, ok := cityAliases[slug]; ok {
		return c
	}
	return slug
}

// DefaultCities are scraped when -cities is not given.
var DefaultCities = []string{
	"casablanca", "rabat", "marrakech", "tanger", "agadir",
	"fès", "meknes", "mohammedia", "settat", "kénitra",
	"temara", "bouznika", "bouskoura", "dar-bouazza", "el-mansouria",
	"sidi-rahhal", "harhoura", "skhirate", "ain-attig", "benslimane",
	"sale", "el-jadida", "oujda", "tetouan", "ait-melloul",
	"had-soualem", "mehdia", "deroua", "berrechid", "oulad-salah",
}

// Sink receives the listings scraped for one city.
type Sink func([]Listing)
