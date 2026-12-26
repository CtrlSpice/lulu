package sprite

import (
	"image"
	"image/color"
	"strings"
	"testing"
)

func TestSnapContactSheetFloodMattePreservesInteriorWhite(t *testing.T) {
	white := color.NRGBA{R: 255, G: 255, B: 255, A: 255}
	plum := color.NRGBA{R: 0x7e, G: 0x38, B: 0x5b, A: 255}

	// 8x8 cell on white matte with a closed plum outline enclosing a white interior eye.
	sheet := image.NewNRGBA(image.Rect(0, 0, 8, 8))
	for y := 0; y < 8; y++ {
		for x := 0; x < 8; x++ {
			sheet.SetNRGBA(x, y, white)
		}
	}
	for y := 1; y <= 6; y++ {
		for x := 1; x <= 6; x++ {
			if x == 1 || x == 6 || y == 1 || y == 6 {
				sheet.SetNRGBA(x, y, plum)
			}
		}
	}

	frames, err := SnapContactSheet(sheet, SnapOptions{
		Cols:         1,
		Rows:         1,
		TargetWidth:  8,
		TargetHeight: 8,
		AutoMatte:    true,
	})
	if err != nil {
		t.Fatalf("SnapContactSheet error: %v", err)
	}
	if got := frames[0].At(0, 0); got.A != 0 {
		t.Fatalf("outer matte corner should be transparent, got %+v", got)
	}
	if got := frames[0].At(3, 3); got != white {
		t.Fatalf("interior white should be preserved under flood-fill, got %+v", got)
	}

	// With GlobalMatte, interior white IS punched out.
	globalFrames, err := SnapContactSheet(sheet, SnapOptions{
		Cols:         1,
		Rows:         1,
		TargetWidth:  8,
		TargetHeight: 8,
		MatteColors:  []color.NRGBA{white},
		GlobalMatte:  true,
	})
	if err != nil {
		t.Fatalf("SnapContactSheet global error: %v", err)
	}
	if got := globalFrames[0].At(3, 3); got.A != 0 {
		t.Fatalf("interior white should be transparent with GlobalMatte, got %+v", got)
	}
}

func TestSnapContactSheetCenterWeightAndPaletteLock(t *testing.T) {
	pal, err := NewPaletteManifest("snap", "", 2, []PaletteEntry{
		{Name: "plum", Hex: "#7e385b"},
		{Name: "blush", Hex: "#f6cccb"},
	})
	if err != nil {
		t.Fatal(err)
	}

	// Single 16x16 block targeting 1x1: outer halo is blush, inner 8x8 core is near-plum.
	sheet := image.NewNRGBA(image.Rect(0, 0, 16, 16))
	halo := color.NRGBA{R: 0xf6, G: 0xcc, B: 0xcb, A: 255}
	nearPlum := color.NRGBA{R: 0x80, G: 0x3a, B: 0x5d, A: 255}
	for y := 0; y < 16; y++ {
		for x := 0; x < 16; x++ {
			if x >= 4 && x < 12 && y >= 4 && y < 12 {
				sheet.SetNRGBA(x, y, nearPlum)
			} else {
				sheet.SetNRGBA(x, y, halo)
			}
		}
	}

	frames, err := SnapContactSheet(sheet, SnapOptions{
		Cols:         1,
		Rows:         1,
		TargetWidth:  1,
		TargetHeight: 1,
		Palette:      &pal,
	})
	if err != nil {
		t.Fatalf("SnapContactSheet error: %v", err)
	}
	// Despite 192 halo pixels vs 64 core pixels, center weighting should select snapped plum.
	if got := FormatHexColor(frames[0].At(0, 0)); got != "#7e385b" {
		t.Fatalf("center-weighted vote = %s, want #7e385b", got)
	}
}

func TestFreezeBaseAndVerifyFrozenRegion(t *testing.T) {
	baseImg := image.NewNRGBA(image.Rect(0, 0, 6, 6))
	plum := color.NRGBA{R: 0x7e, G: 0x38, B: 0x5b, A: 255}
	blush := color.NRGBA{R: 0xf6, G: 0xcc, B: 0xcb, A: 255}
	for y := 0; y < 6; y++ {
		for x := 0; x < 6; x++ {
			baseImg.SetNRGBA(x, y, plum)
		}
	}
	base, _ := NewNativeSprite(baseImg, nil)

	// Sheet is solid blush; FreezeBase must keep everything outside editRect equal to plum.
	sheet := image.NewNRGBA(image.Rect(0, 0, 12, 12))
	for y := 0; y < 12; y++ {
		for x := 0; x < 12; x++ {
			sheet.SetNRGBA(x, y, blush)
		}
	}
	editRect := image.Rect(2, 2, 4, 4)
	frames, err := SnapContactSheet(sheet, SnapOptions{
		Cols:         1,
		Rows:         1,
		TargetWidth:  6,
		TargetHeight: 6,
		FreezeBase:   &base,
		EditRect:     editRect,
	})
	if err != nil {
		t.Fatalf("SnapContactSheet freeze error: %v", err)
	}
	if err := VerifyFrozenRegion(base, frames[0], editRect); err != nil {
		t.Fatalf("VerifyFrozenRegion unexpected error: %v", err)
	}
	if frames[0].At(2, 2) != blush {
		t.Fatalf("expected editable pixel to update to blush, got %+v", frames[0].At(2, 2))
	}

	// Single pixel drift outside editRect must fail with exact coordinate.
	badImg := frames[0].Image()
	badImg.SetNRGBA(0, 5, blush)
	bad, _ := NewNativeSprite(badImg, nil)
	if err := VerifyFrozenRegion(base, bad, editRect); err == nil || !strings.Contains(err.Error(), "[0, 5]") {
		t.Fatalf("expected frozen region drift at [0, 5], got: %v", err)
	}

	// Empty and out-of-bounds editRect must be rejected.
	if err := VerifyFrozenRegion(base, frames[0], image.Rectangle{}); err == nil {
		t.Fatal("expected empty editRect to fail VerifyFrozenRegion")
	}
	if err := VerifyFrozenRegion(base, frames[0], image.Rect(4, 4, 8, 8)); err == nil {
		t.Fatal("expected out-of-bounds editRect to fail VerifyFrozenRegion")
	}
}

func TestAutoMattePreservesSingleOpaqueCornerOnTransparentSprite(t *testing.T) {
	plum := color.NRGBA{R: 0x7e, G: 0x38, B: 0x5b, A: 255}
	// Transparent 4x4 cell where a single sprite outline pixel touches corner [0, 0].
	cell := image.NewNRGBA(image.Rect(0, 0, 4, 4))
	cell.SetNRGBA(0, 0, plum)
	cell.SetNRGBA(1, 0, plum)
	cell.SetNRGBA(0, 1, plum)

	frames, err := SnapContactSheet(cell, SnapOptions{
		Cols:         1,
		Rows:         1,
		TargetWidth:  4,
		TargetHeight: 4,
		AutoMatte:    true,
	})
	if err != nil {
		t.Fatalf("SnapContactSheet error: %v", err)
	}
	if got := frames[0].At(0, 0); got != plum {
		t.Fatalf("single opaque corner pixel on transparent sprite was stripped: got %+v, want %+v", got, plum)
	}
	if got := frames[0].At(3, 3); got.A != 0 {
		t.Fatalf("transparent corner should remain transparent: got %+v", got)
	}
}
