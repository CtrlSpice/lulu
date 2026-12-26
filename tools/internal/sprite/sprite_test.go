package sprite

import (
	"image"
	"image/color"
	"strings"
	"testing"
)

func TestNativeSpriteValidationAndImmutability(t *testing.T) {
	var zero NativeSprite
	if err := zero.Validate(); err == nil {
		t.Fatal("zero-value NativeSprite must fail Validate")
	}

	pal, err := NewPaletteManifest("mini", "", 2, []PaletteEntry{
		{Name: "plum", Hex: "#7e385b"},
		{Name: "blush", Hex: "#f6cccb"},
	})
	if err != nil {
		t.Fatal(err)
	}

	// Valid image with dirty zero-alpha RGB normalized to {0,0,0,0}.
	src := image.NewNRGBA(image.Rect(0, 0, 2, 2))
	src.SetNRGBA(0, 0, color.NRGBA{R: 0x7e, G: 0x38, B: 0x5b, A: 255})
	src.SetNRGBA(1, 0, color.NRGBA{R: 0xf6, G: 0xcc, B: 0xcb, A: 255})
	src.SetNRGBA(0, 1, color.NRGBA{R: 123, G: 45, B: 67, A: 0})
	ns, err := NewNativeSprite(src, &pal)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if ns.At(0, 1) != (color.NRGBA{}) {
		t.Fatalf("zero-alpha pixel not normalized: %+v", ns.At(0, 1))
	}

	// Mutating src or Image() clone must not mutate ns.
	src.SetNRGBA(0, 0, color.NRGBA{R: 0, G: 0, B: 0, A: 255})
	clone := ns.Image()
	clone.SetNRGBA(0, 0, color.NRGBA{R: 0, G: 255, B: 0, A: 255})
	if FormatHexColor(ns.At(0, 0)) != "#7e385b" {
		t.Fatalf("NativeSprite was mutated: %s", FormatHexColor(ns.At(0, 0)))
	}

	// Semi-transparent fringe must fail with exact [x, y].
	fringe := image.NewNRGBA(image.Rect(0, 0, 4, 4))
	fringe.SetNRGBA(2, 3, color.NRGBA{R: 0x7e, G: 0x38, B: 0x5b, A: 128})
	if _, err := NewNativeSprite(fringe, nil); err == nil || !strings.Contains(err.Error(), "[2, 3]") {
		t.Fatalf("expected semi-transparent error at [2, 3], got: %v", err)
	}

	// Off-palette pixel must fail with exact [x, y] and hex.
	off := image.NewNRGBA(image.Rect(0, 0, 4, 4))
	off.SetNRGBA(1, 2, color.NRGBA{R: 0x12, G: 0x34, B: 0x56, A: 255})
	if _, err := NewNativeSprite(off, &pal); err == nil || !strings.Contains(err.Error(), "[1, 2]") || !strings.Contains(err.Error(), "#123456") {
		t.Fatalf("expected off-palette error at [1, 2] #123456, got: %v", err)
	}
}

func TestScaledExportPairAndMixelDetection(t *testing.T) {
	src := image.NewNRGBA(image.Rect(0, 0, 3, 2))
	src.SetNRGBA(0, 0, color.NRGBA{R: 0x7e, G: 0x38, B: 0x5b, A: 255})
	src.SetNRGBA(2, 1, color.NRGBA{R: 0xf6, G: 0xcc, B: 0xcb, A: 255})
	ns, err := NewNativeSprite(src, nil)
	if err != nil {
		t.Fatal(err)
	}

	se, err := ExportScale(ns, 4)
	if err != nil {
		t.Fatalf("ExportScale error: %v", err)
	}
	if se.Width() != 12 || se.Height() != 8 || se.Scale() != 4 {
		t.Fatalf("unexpected ScaledExport dims %dx%d scale %d", se.Width(), se.Height(), se.Scale())
	}
	if err := VerifyScaledPair(ns, se); err != nil {
		t.Fatalf("VerifyScaledPair error: %v", err)
	}
	down, err := se.Native()
	if err != nil {
		t.Fatal(err)
	}
	if err := VerifyScaledPair(down, se); err != nil {
		t.Fatalf("round-trip pair error: %v", err)
	}

	// Non-divisible dimensions must fail.
	badSize := image.NewNRGBA(image.Rect(0, 0, 10, 8))
	if _, err := NewScaledExport(badSize, 4, nil); err == nil {
		t.Fatal("expected non-divisible error")
	}

	// Single mixel pixel inside a 4x4 block must fail with exact [x, y].
	mixel := se.Image()
	mixel.SetNRGBA(9, 6, color.NRGBA{R: 0xff, G: 0x00, B: 0x00, A: 255})
	if _, err := NewScaledExport(mixel, 4, nil); err == nil || !strings.Contains(err.Error(), "[9, 6]") {
		t.Fatalf("expected mixel error at [9, 6], got: %v", err)
	}

	// Pair drift must report native [x, y].
	driftedSrc := ns.Image()
	driftedSrc.SetNRGBA(2, 1, color.NRGBA{R: 0xaa, G: 0xbb, B: 0xcc, A: 255})
	drifted, _ := NewNativeSprite(driftedSrc, nil)
	if err := VerifyScaledPair(drifted, se); err == nil || !strings.Contains(err.Error(), "[2, 1]") {
		t.Fatalf("expected pair drift at [2, 1], got: %v", err)
	}
}
