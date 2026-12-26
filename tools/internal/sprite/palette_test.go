package sprite

import (
	"image/color"
	"math"
	"testing"
)

func almostEqual(a, b, tol float64) bool {
	return math.Abs(a-b) <= tol
}

func TestRGBToOKLabReferenceValues(t *testing.T) {
	black := RGBToOKLab(0, 0, 0)
	if !almostEqual(black.L, 0, 1e-6) || !almostEqual(black.A, 0, 1e-6) || !almostEqual(black.B, 0, 1e-6) {
		t.Fatalf("black OKLab = %+v, want (0,0,0)", black)
	}

	white := RGBToOKLab(255, 255, 255)
	if !almostEqual(white.L, 1, 1e-5) || !almostEqual(white.A, 0, 1e-5) || !almostEqual(white.B, 0, 1e-5) {
		t.Fatalf("white OKLab = %+v, want (1,0,0)", white)
	}

	// Standard OKLab reference points for sRGB primaries (Björn Ottosson).
	red := RGBToOKLab(255, 0, 0)
	if !almostEqual(red.L, 0.627955, 1e-4) || !almostEqual(red.A, 0.224863, 1e-4) || !almostEqual(red.B, 0.125846, 1e-4) {
		t.Fatalf("red OKLab = %+v, want ~(0.627955, 0.224863, 0.125846)", red)
	}

	green := RGBToOKLab(0, 255, 0)
	if !almostEqual(green.L, 0.866440, 1e-4) || !almostEqual(green.A, -0.233887, 1e-4) || !almostEqual(green.B, 0.179498, 1e-4) {
		t.Fatalf("green OKLab = %+v, want ~(0.866440, -0.233887, 0.179498)", green)
	}

	blue := RGBToOKLab(0, 0, 255)
	if !almostEqual(blue.L, 0.452014, 1e-4) || !almostEqual(blue.A, -0.032457, 1e-4) || !almostEqual(blue.B, -0.311528, 1e-4) {
		t.Fatalf("blue OKLab = %+v, want ~(0.452014, -0.032457, -0.311528)", blue)
	}

	// Madoromi Night is darker than Day in perceptual lightness.
	night := RGBToOKLab(0x1f, 0x1d, 0x2e)
	day := RGBToOKLab(0xfa, 0xf4, 0xed)
	if !(night.L < 0.3 && day.L > 0.95) {
		t.Fatalf("unexpected Madoromi lightness: night=%v day=%v", night.L, day.L)
	}
}

func TestParseAndFormatHexColor(t *testing.T) {
	c, err := ParseHexColor("#1F1d2E")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	want := color.NRGBA{R: 0x1f, G: 0x1d, B: 0x2e, A: 255}
	if c != want {
		t.Fatalf("got %+v, want %+v", c, want)
	}
	if got := FormatHexColor(c); got != "#1f1d2e" {
		t.Fatalf("FormatHexColor = %q, want #1f1d2e", got)
	}
	for _, bad := range []string{"1f1d2e", "#fff", "#1f1d2e00", "#zzzzzz", ""} {
		if _, err := ParseHexColor(bad); err == nil {
			t.Errorf("ParseHexColor(%q) expected error, got nil", bad)
		}
	}
}

func TestPaletteManifestGuardsAndNearest(t *testing.T) {
	var zero PaletteManifest
	if err := zero.Validate(); err == nil {
		t.Fatal("zero-value PaletteManifest must fail Validate")
	}
	if _, err := zero.Nearest(color.NRGBA{R: 255, A: 255}); err == nil {
		t.Fatal("zero-value PaletteManifest must fail Nearest")
	}

	pm, err := NewPaletteManifest("test", "desc", 3, []PaletteEntry{
		{Name: "plum", Hex: "#7e385b"},
		{Name: "blush", Hex: "#f6cccb"},
		{Name: "night", Hex: "#1f1d2e"},
	})
	if err != nil {
		t.Fatalf("NewPaletteManifest error: %v", err)
	}
	// Mutating returned slice must not affect manifest.
	entries := pm.Entries()
	entries[0].Name = "mutated"
	if pm.Entries()[0].Name != "plum" {
		t.Fatal("PaletteManifest Entries() did not return a defensive copy")
	}

	near, err := pm.Nearest(color.NRGBA{R: 0xf4, G: 0xc8, B: 0xc7, A: 255})
	if err != nil {
		t.Fatalf("Nearest error: %v", err)
	}
	if FormatHexColor(near) != "#f6cccb" {
		t.Fatalf("Nearest = %s, want #f6cccb", FormatHexColor(near))
	}

	merged, err := MergePalettes("merged", pm, pm)
	if err != nil {
		t.Fatalf("MergePalettes error: %v", err)
	}
	if len(merged.Colors()) != 3 {
		t.Fatalf("MergePalettes len = %d, want 3", len(merged.Colors()))
	}

	if _, err := NewPaletteManifest("dup", "", 3, []PaletteEntry{
		{Name: "a", Hex: "#111111"},
		{Name: "b", Hex: "#111111"},
	}); err == nil {
		t.Fatal("expected duplicate colour error")
	}
	if _, err := NewPaletteManifest("over", "", 1, []PaletteEntry{
		{Name: "a", Hex: "#111111"},
		{Name: "b", Hex: "#222222"},
	}); err == nil {
		t.Fatal("expected max_colors exceeded error")
	}
}
