package mubawab

import (
	"testing"
)

func TestMubawabPageURL(t *testing.T) {
	base := "https://www.mubawab.ma/fr/ct/rabat/immobilier-a-vendre-all:sc:apartment-sale"
	want := "https://www.mubawab.ma/fr/ct/rabat/immobilier-a-vendre-all:p:3:sc:apartment-sale"
	if got := mubawabPageURL(base, 3); got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}

const mubawabBlock = `<div class="listingBox w100">
<h2 class="listingTit col-11"><a href="https://www.mubawab.ma/fr/pa/123456/bel-appartement">Bel appartement 3ème étage</a></h2>
<span class="priceTag hardShadow"><bdi>1 250 000 DH</bdi></span>
<span>95 m²</span><span>4 Pièces</span><span>2 Chambres</span><span>2 Salles de bains</span>
<span class="listingH3"> <i class="icon-location"></i> Agdal, Rabat </span>
<div class="adFeature"><i></i><span>Bon état</span></div>
</a></div></div></div>`

func TestParseMubawabPage(t *testing.T) {
	rows := parseMubawabPage(mubawabBlock, "rabat", "apartment")
	if len(rows) != 1 {
		t.Fatalf("got %d rows, want 1", len(rows))
	}
	l := rows[0]
	checks := []struct {
		name      string
		got, want any
	}{
		{"source_id", l.SourceID, "mubawab_123456"},
		{"price", l.Price, 1250000},
		{"surface", l.Surface, 95},
		{"price_m2", l.PriceM2, 13158},
		{"rooms", *l.Rooms, 4},
		{"bedrooms", *l.Bedrooms, 2},
		{"bathrooms", *l.Bathrooms, 2},
		{"district", l.DistrictName, "Agdal"},
		{"floor", *l.Floor, 3},
		{"condition", l.Condition, "bon_etat"},
	}
	for _, c := range checks {
		if c.got != c.want {
			t.Errorf("%s = %v, want %v", c.name, c.got, c.want)
		}
	}
}

func TestParseMubawabSkipsPriceOnRequest(t *testing.T) {
	block := `<div class="listingBox">
<h2 class="listingTit"><a href="https://www.mubawab.ma/fr/pa/9/x">Appartement 80 m²</a></h2>
<span class="priceTag">Prix à consulter</span>
</a></div></div></div>`
	if rows := parseMubawabPage(block, "rabat", "apartment"); len(rows) != 0 {
		t.Errorf("listing without a price was kept: %+v", rows)
	}
}

func TestExtractFloor(t *testing.T) {
	cases := map[string]int{
		"Appartement au rez-de-chaussée": 0,
		"Deuxième étage avec ascenseur":  2,
		"étage 5":                        5,
		"situé au 4ème":                  4,
	}
	for text, want := range cases {
		got := extractFloor([]string{text})
		if got == nil || *got != want {
			t.Errorf("extractFloor(%q) = %v, want %d", text, got, want)
		}
	}
	if got := extractFloor([]string{"Belle vue mer"}); got != nil {
		t.Errorf("unexpected floor %d", *got)
	}
}
