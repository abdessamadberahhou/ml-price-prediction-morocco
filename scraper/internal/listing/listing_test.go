package listing

import (
	"testing"
)

func TestSlugify(t *testing.T) {
	cases := map[string]string{
		"Kénitra":     "kenitra",
		"Fès":         "fes",
		"Dar Bouazza": "dar-bouazza",
		"  Salé  ":    "sale",
		"":            "n-a",
	}
	for in, want := range cases {
		if got := Slugify(in); got != want {
			t.Errorf("Slugify(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestCanonicalCity(t *testing.T) {
	if got := CanonicalCity("errahma"); got != "dar-bouazza" {
		t.Errorf("errahma -> %q", got)
	}
	if got := CanonicalCity("rabat"); got != "rabat" {
		t.Errorf("rabat -> %q", got)
	}
}
