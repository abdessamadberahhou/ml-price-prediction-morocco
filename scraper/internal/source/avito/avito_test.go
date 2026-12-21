package avito

import (
	"testing"
)

func avitoItem() map[string]any {
	return map[string]any{
		"id":       "777",
		"href":     "https://www.avito.ma/fr/maarif/appartements/Appartement_777.htm",
		"subject":  "Appartement lumineux",
		"location": "Casablanca, Maârif",
		"price":    map[string]any{"value": float64(1500000)},
		"params": map[string]any{"secondary": []any{
			map[string]any{"label": "Surface totale", "value": "100"},
			map[string]any{"label": "Chambres", "value": "3"},
			map[string]any{"label": "Salle de bain", "value": "2"},
			map[string]any{"label": "Étage", "value": "4"},
		}},
	}
}

func TestParseAvitoItem(t *testing.T) {
	l := parseAvitoItem(avitoItem(), "rabat", "apartment")
	if l == nil {
		t.Fatal("item rejected")
	}
	if l.CitySlug != "casablanca" || l.DistrictName != "Maârif" {
		t.Errorf("location = %q / %q, want casablanca / Maârif", l.CitySlug, l.DistrictName)
	}
	if l.Price != 1500000 || l.Surface != 100 || l.PriceM2 != 15000 {
		t.Errorf("price/surface/m2 = %d/%d/%d", l.Price, l.Surface, l.PriceM2)
	}
	if *l.Bedrooms != 3 || *l.Rooms != 4 || *l.Bathrooms != 2 || *l.Floor != 4 {
		t.Errorf("rooms = %d bedrooms = %d bathrooms = %d floor = %d", *l.Rooms, *l.Bedrooms, *l.Bathrooms, *l.Floor)
	}
	if l.PropertyType != "apartment" || l.SourceID != "avito_777" {
		t.Errorf("type/id = %q/%q", l.PropertyType, l.SourceID)
	}
}

func TestParseAvitoRejectsNonRealEstate(t *testing.T) {
	item := avitoItem()
	item["href"] = "https://www.avito.ma/fr/casablanca/confort_de_la_maison/Canape_1.htm"
	if l := parseAvitoItem(item, "casablanca", "apartment"); l != nil {
		t.Errorf("non-real-estate item kept: %+v", l)
	}
}

func TestFindListingsNested(t *testing.T) {
	tree := map[string]any{"componentProps": map[string]any{"ads": map[string]any{
		"totalListingAds": float64(10),
		"ads":             []any{map[string]any{"subject": "x", "price": map[string]any{}}},
	}}}
	if got := len(findListings(tree)); got != 1 {
		t.Errorf("found %d listings, want 1", got)
	}
	if got := avitoTotal(tree); got != 10 {
		t.Errorf("total = %d, want 10", got)
	}
}
