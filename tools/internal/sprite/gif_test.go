package sprite

import (
	"bytes"
	"image"
	"image/color"
	"image/gif"
	"strings"
	"testing"
)

func TestEncodeAndVerifyTransparentGIFWithOpaqueBlack(t *testing.T) {
	pal, err := NewPaletteManifest("gif-test", "", 2, []PaletteEntry{
		{Name: "black", Hex: "#000000"},
		{Name: "blush", Hex: "#f6cccb"},
	})
	if err != nil {
		t.Fatal(err)
	}
	black := color.NRGBA{R: 0, G: 0, B: 0, A: 255}
	blush := color.NRGBA{R: 0xf6, G: 0xcc, B: 0xcb, A: 255}

	// Frame 0 has black + blush on left; frame 1 moves them right.
	f0 := image.NewNRGBA(image.Rect(0, 0, 4, 4))
	f0.SetNRGBA(0, 0, black)
	f0.SetNRGBA(1, 0, blush)
	f1 := image.NewNRGBA(image.Rect(0, 0, 4, 4))
	f1.SetNRGBA(2, 0, black)
	f1.SetNRGBA(3, 0, blush)
	s0, _ := NewNativeSprite(f0, &pal)
	s1, _ := NewNativeSprite(f1, &pal)

	var buf bytes.Buffer
	err = EncodeTransparentGIF(&buf, []NativeSprite{s0, s1}, GIFOptions{Scale: 4, FPS: 4})
	if err != nil {
		t.Fatalf("EncodeTransparentGIF error: %v", err)
	}

	// Verify palette slot 0 is transparent and opaque #000000 did not collide.
	decoded, err := gif.DecodeAll(bytes.NewReader(buf.Bytes()))
	if err != nil {
		t.Fatalf("decode emitted GIF: %v", err)
	}
	slot0 := color.NRGBAModel.Convert(decoded.Image[0].Palette[0]).(color.NRGBA)
	if slot0.A != 0 {
		t.Fatalf("palette slot 0 alpha = %d, want 0", slot0.A)
	}
	pxBlack := color.NRGBAModel.Convert(decoded.Image[0].At(0, 0)).(color.NRGBA)
	if pxBlack != black {
		t.Fatalf("opaque black pixel collided with transparency: got %+v", pxBlack)
	}

	rep, err := VerifyAnimatedGIF(bytes.NewReader(buf.Bytes()), GIFCheckOptions{
		ExpectedWidth:  16,
		ExpectedHeight: 16,
		ExpectedScale:  4,
		Transparency:   TransparencyRequired,
		RequireLoop:    true,
		Palette:        &pal,
	})
	if err != nil {
		t.Fatalf("VerifyAnimatedGIF error: %v", err)
	}
	if rep.FrameCount != 2 || !rep.HasTransparency || rep.Disposals[0] != gif.DisposalBackground {
		t.Fatalf("unexpected report: %+v", rep)
	}
}

func TestVerifyAnimatedGIFRejectsBrokenFrames(t *testing.T) {
	transPal := color.Palette{
		color.RGBA{0, 0, 0, 0},
		color.RGBA{0x7e, 0x38, 0x5b, 255},
		color.RGBA{0xff, 0x00, 0x00, 255},
	}
	manifest, _ := NewPaletteManifest("p", "", 1, []PaletteEntry{
		{Name: "plum", Hex: "#7e385b"},
	})

	makeMovingGIF := func(disposal byte) []byte {
		f0 := image.NewPaletted(image.Rect(0, 0, 8, 8), transPal)
		f1 := image.NewPaletted(image.Rect(0, 0, 8, 8), transPal)
		for y := 0; y < 4; y++ {
			for x := 0; x < 4; x++ {
				f0.SetColorIndex(x, y, 1)
				f1.SetColorIndex(x+4, y+4, 1)
			}
		}
		var b bytes.Buffer
		_ = gif.EncodeAll(&b, &gif.GIF{
			Image:     []*image.Paletted{f0, f1},
			Delay:     []int{10, 10},
			Disposal:  []byte{disposal, disposal},
			LoopCount: 0,
			Config:    image.Config{ColorModel: transPal, Width: 8, Height: 8},
		})
		return b.Bytes()
	}

	makeStaticTransparentGIF := func(disposal byte) []byte {
		f0 := image.NewPaletted(image.Rect(0, 0, 8, 8), transPal)
		f1 := image.NewPaletted(image.Rect(0, 0, 8, 8), transPal)
		for y := 0; y < 4; y++ {
			for x := 0; x < 4; x++ {
				f0.SetColorIndex(x, y, 1)
				f1.SetColorIndex(x, y, 1)
			}
		}
		var b bytes.Buffer
		_ = gif.EncodeAll(&b, &gif.GIF{
			Image:     []*image.Paletted{f0, f1},
			Delay:     []int{10, 10},
			Disposal:  []byte{disposal, disposal},
			LoopCount: 0,
			Config:    image.Config{ColorModel: transPal, Width: 8, Height: 8},
		})
		return b.Bytes()
	}

	// Moving sprite with DisposalNone must fire exact ghosting error with frame and [x, y].
	if _, err := VerifyAnimatedGIF(bytes.NewReader(makeMovingGIF(gif.DisposalNone)), GIFCheckOptions{
		Transparency: TransparencyRequired,
	}); err == nil || !strings.Contains(err.Error(), "transparent ghosting on frame 1 at [0, 0]") {
		t.Fatalf("expected ghosting error on frame 1 [0, 0], got: %v", err)
	}

	// Moving sprite with DisposalUnspecified (0) must also fire exact ghosting error.
	if _, err := VerifyAnimatedGIF(bytes.NewReader(makeMovingGIF(0)), GIFCheckOptions{
		Transparency: TransparencyRequired,
	}); err == nil || !strings.Contains(err.Error(), "transparent ghosting on frame 1 at [0, 0]") {
		t.Fatalf("expected ghosting error for DisposalUnspecified, got: %v", err)
	}

	// Static transparent multi-frame GIF with DisposalNone must still fail unsafe-disposal check.
	if _, err := VerifyAnimatedGIF(bytes.NewReader(makeStaticTransparentGIF(gif.DisposalNone)), GIFCheckOptions{
		Transparency: TransparencyRequired,
	}); err == nil || !strings.Contains(err.Error(), "unsafe disposal 1") {
		t.Fatalf("expected unsafe disposal 1 error on static transparent GIF, got: %v", err)
	}

	// Static transparent multi-frame GIF with DisposalUnspecified (0) must fail unsafe-disposal check.
	if _, err := VerifyAnimatedGIF(bytes.NewReader(makeStaticTransparentGIF(0)), GIFCheckOptions{
		Transparency: TransparencyRequired,
	}); err == nil || !strings.Contains(err.Error(), "unsafe disposal 0") {
		t.Fatalf("expected unsafe disposal 0 error on static transparent GIF, got: %v", err)
	}

	// Opaque-expected GIF containing transparent pixels must fail with frame index and [x, y].
	if _, err := VerifyAnimatedGIF(bytes.NewReader(makeMovingGIF(gif.DisposalBackground)), GIFCheckOptions{
		Transparency: TransparencyOpaque,
	}); err == nil || !strings.Contains(err.Error(), "opaque GIF frame 0 has transparent pixel at [4, 0]") {
		t.Fatalf("expected opaque GIF transparent pixel error at frame 0 [4, 0], got: %v", err)
	}

	// Opaque GIF with DisposalNone delta frames (including transparent palette slot on frame 1) must PASS cleanly.
	opaquePal := color.Palette{
		color.RGBA{0x1f, 0x1d, 0x2e, 255},
		color.RGBA{0x7e, 0x38, 0x5b, 255},
	}
	deltaPal := color.Palette{
		color.RGBA{0, 0, 0, 0},
		color.RGBA{0x7e, 0x38, 0x5b, 255},
	}
	of0 := image.NewPaletted(image.Rect(0, 0, 8, 8), opaquePal)
	of1 := image.NewPaletted(image.Rect(0, 4, 8, 8), deltaPal)
	for y := 4; y < 8; y++ {
		for x := 4; x < 8; x++ {
			of1.SetColorIndex(x, y, 1)
		}
		// Leave block [0..4, 4..8] at index 0 (transparent delta slot preserving opaque canvas).
	}
	var ob bytes.Buffer
	_ = gif.EncodeAll(&ob, &gif.GIF{
		Image:     []*image.Paletted{of0, of1},
		Delay:     []int{10, 10},
		Disposal:  []byte{gif.DisposalNone, gif.DisposalNone},
		LoopCount: 0,
		Config:    image.Config{ColorModel: opaquePal, Width: 8, Height: 8},
	})
	if _, err := VerifyAnimatedGIF(bytes.NewReader(ob.Bytes()), GIFCheckOptions{
		ExpectedScale: 4,
		Transparency:  TransparencyOpaque,
		RequireLoop:   true,
	}); err != nil {
		t.Fatalf("opaque delta GIF should pass, got: %v", err)
	}

	// Mixel inside GIF frame must be caught with frame index and [x, y].
	mf := image.NewPaletted(image.Rect(0, 0, 8, 8), transPal)
	mf.SetColorIndex(5, 6, 1)
	var mb bytes.Buffer
	_ = gif.EncodeAll(&mb, &gif.GIF{
		Image:     []*image.Paletted{mf},
		Delay:     []int{10},
		Disposal:  []byte{gif.DisposalBackground},
		LoopCount: 0,
		Config:    image.Config{ColorModel: transPal, Width: 8, Height: 8},
	})
	if _, err := VerifyAnimatedGIF(bytes.NewReader(mb.Bytes()), GIFCheckOptions{
		ExpectedScale: 4,
		Transparency:  TransparencyRequired,
	}); err == nil || !strings.Contains(err.Error(), "frame 0") || !strings.Contains(err.Error(), "[4, 4]") {
		t.Fatalf("expected mixel error at frame 0 [4, 4], got: %v", err)
	}

	// Off-palette pixel inside GIF frame must be caught with frame index and [x, y].
	pf := image.NewPaletted(image.Rect(0, 0, 4, 4), transPal)
	pf.SetColorIndex(2, 1, 2)
	var pb bytes.Buffer
	_ = gif.EncodeAll(&pb, &gif.GIF{
		Image:     []*image.Paletted{pf},
		Delay:     []int{10},
		Disposal:  []byte{gif.DisposalBackground},
		LoopCount: 0,
		Config:    image.Config{ColorModel: transPal, Width: 4, Height: 4},
	})
	if _, err := VerifyAnimatedGIF(bytes.NewReader(pb.Bytes()), GIFCheckOptions{
		Transparency: TransparencyRequired,
		Palette:      &manifest,
	}); err == nil || !strings.Contains(err.Error(), "frame 0") || !strings.Contains(err.Error(), "[2, 1]") {
		t.Fatalf("expected off-palette error at frame 0 [2, 1], got: %v", err)
	}
}
