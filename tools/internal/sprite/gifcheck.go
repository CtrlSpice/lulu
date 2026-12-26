package sprite

import (
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/gif"
	"io"
)

// TransparencyExpectation specifies whether a GIF must be transparent, opaque, or either.
type TransparencyExpectation int

const (
	// TransparencyAny allows either transparent or opaque GIFs.
	TransparencyAny TransparencyExpectation = iota
	// TransparencyRequired requires a transparent background and safe disposal.
	TransparencyRequired
	// TransparencyOpaque requires every composited canvas pixel to be fully opaque.
	TransparencyOpaque
)

// GIFCheckOptions configures animated GIF verification.
type GIFCheckOptions struct {
	ExpectedWidth  int
	ExpectedHeight int
	ExpectedScale  int
	Transparency   TransparencyExpectation
	RequireLoop    bool
	Palette        *PaletteManifest
}

// GIFReport summarizes structural facts about a verified GIF.
type GIFReport struct {
	Width           int
	Height          int
	FrameCount      int
	LoopCount       int
	HasTransparency bool
	Disposals       []byte
}

// VerifyAnimatedGIF decodes and verifies an animated GIF stream, including
// full GIF89a canvas compositing, wrap-around ghosting detection, disposal
// safety for transparent animations, integer block uniformity, and palette lock.
func VerifyAnimatedGIF(r io.Reader, opts GIFCheckOptions) (GIFReport, error) {
	if opts.Palette != nil {
		if err := opts.Palette.Validate(); err != nil {
			return GIFReport{}, fmt.Errorf("gif palette: %w", err)
		}
	}

	g, err := gif.DecodeAll(r)
	if err != nil {
		return GIFReport{}, fmt.Errorf("decode GIF: %w", err)
	}
	if len(g.Image) == 0 {
		return GIFReport{}, errors.New("GIF contains no frames")
	}
	if len(g.Delay) != len(g.Image) {
		return GIFReport{}, fmt.Errorf("GIF delay count %d does not match frame count %d", len(g.Delay), len(g.Image))
	}

	w, h := g.Config.Width, g.Config.Height
	if w <= 0 || h <= 0 {
		b := g.Image[0].Bounds()
		w, h = b.Dx(), b.Dy()
	}
	if w <= 0 || h <= 0 {
		return GIFReport{}, fmt.Errorf("GIF dimensions must be positive, got %dx%d", w, h)
	}
	if opts.ExpectedWidth > 0 && w != opts.ExpectedWidth {
		return GIFReport{}, fmt.Errorf("expected GIF width %d, got %d", opts.ExpectedWidth, w)
	}
	if opts.ExpectedHeight > 0 && h != opts.ExpectedHeight {
		return GIFReport{}, fmt.Errorf("expected GIF height %d, got %d", opts.ExpectedHeight, h)
	}
	if opts.ExpectedScale >= 2 && (w%opts.ExpectedScale != 0 || h%opts.ExpectedScale != 0) {
		return GIFReport{}, fmt.Errorf("GIF dimensions %dx%d are not divisible by scale %d", w, h, opts.ExpectedScale)
	}
	if opts.RequireLoop && g.LoopCount != 0 {
		return GIFReport{}, fmt.Errorf("expected infinite loop (loop_count 0), got %d", g.LoopCount)
	}

	screenRect := image.Rect(0, 0, w, h)
	disposals := make([]byte, len(g.Image))
	for i, d := range g.Disposal {
		if i < len(disposals) {
			disposals[i] = d
		}
	}

	hasAnyTransparency := false
	unsafeDisposalFrame := -1
	var unsafeDisposalMethod byte
	for i, frame := range g.Image {
		if g.Delay[i] < 0 {
			return GIFReport{}, fmt.Errorf("frame %d has negative delay %d", i, g.Delay[i])
		}
		if !frame.Bounds().In(screenRect) {
			return GIFReport{}, fmt.Errorf("frame %d bounds %v exceed logical screen %v", i, frame.Bounds(), screenRect)
		}
		d := disposals[i]
		if d > gif.DisposalPrevious {
			return GIFReport{}, fmt.Errorf("frame %d has invalid disposal method %d", i, d)
		}

		frameHasTransSlot := false
		for pi, c := range frame.Palette {
			nc := color.NRGBAModel.Convert(c).(color.NRGBA)
			if nc.A != 0 && nc.A != 255 {
				return GIFReport{}, fmt.Errorf("frame %d palette entry %d has semi-transparent alpha %d", i, pi, nc.A)
			}
			if nc.A == 0 {
				frameHasTransSlot = true
				hasAnyTransparency = true
			}
		}

		if opts.Transparency == TransparencyRequired && !frameHasTransSlot {
			return GIFReport{}, fmt.Errorf("frame %d lacks a transparent palette slot", i)
		}
		if len(g.Image) > 1 && unsafeDisposalFrame == -1 && (d == 0 || d == gif.DisposalNone) {
			unsafeDisposalFrame = i
			unsafeDisposalMethod = d
		}
	}

	isTransparentAnim := opts.Transparency == TransparencyRequired
	canvas := image.NewNRGBA(screenRect)
	for i, frame := range g.Image {
		fb := frame.Bounds()

		if isTransparentAnim && i > 0 {
			if err := checkTransparentGhosting(canvas, frame, w, h, i, false); err != nil {
				return GIFReport{}, err
			}
		}

		var prevCanvas *image.NRGBA
		if disposals[i] == gif.DisposalPrevious {
			prevCanvas = cloneNRGBA(canvas)
		}

		for y := fb.Min.Y; y < fb.Max.Y; y++ {
			for x := fb.Min.X; x < fb.Max.X; x++ {
				nc := color.NRGBAModel.Convert(frame.At(x, y)).(color.NRGBA)
				if nc.A == 255 {
					canvas.SetNRGBA(x, y, nc)
				}
			}
		}

		if i == 0 {
			firstTransX, firstTransY := -1, -1
			for y := 0; y < h; y++ {
				for x := 0; x < w; x++ {
					if canvas.NRGBAAt(x, y).A == 0 {
						firstTransX, firstTransY = x, y
						break
					}
				}
				if firstTransX != -1 {
					break
				}
			}
			if opts.Transparency == TransparencyRequired && firstTransX == -1 {
				return GIFReport{}, errors.New("transparent GIF frame 0 has no transparent canvas pixels")
			}
			if opts.Transparency == TransparencyOpaque && firstTransX != -1 {
				return GIFReport{}, fmt.Errorf("opaque GIF frame 0 has transparent pixel at [%d, %d]", firstTransX, firstTransY)
			}
			if opts.Transparency == TransparencyAny && firstTransX != -1 {
				isTransparentAnim = true
			}
		} else if opts.Transparency == TransparencyOpaque {
			for y := 0; y < h; y++ {
				for x := 0; x < w; x++ {
					if canvas.NRGBAAt(x, y).A != 255 {
						return GIFReport{}, fmt.Errorf("opaque GIF frame %d has transparent pixel at [%d, %d]", i, x, y)
					}
				}
			}
		}

		if opts.ExpectedScale >= 2 {
			if err := checkCanvasUniformScale(canvas, opts.ExpectedScale, i); err != nil {
				return GIFReport{}, err
			}
		}
		if opts.Palette != nil {
			if err := checkCanvasPalette(canvas, opts.Palette, i); err != nil {
				return GIFReport{}, err
			}
		}

		switch disposals[i] {
		case gif.DisposalBackground:
			for y := fb.Min.Y; y < fb.Max.Y; y++ {
				for x := fb.Min.X; x < fb.Max.X; x++ {
					canvas.SetNRGBA(x, y, color.NRGBA{})
				}
			}
		case gif.DisposalPrevious:
			for y := fb.Min.Y; y < fb.Max.Y; y++ {
				for x := fb.Min.X; x < fb.Max.X; x++ {
					canvas.SetNRGBA(x, y, prevCanvas.NRGBAAt(x, y))
				}
			}
		}
	}

	// Wrap-around check from end of loop back onto frame 0.
	if isTransparentAnim && len(g.Image) > 1 {
		if err := checkTransparentGhosting(canvas, g.Image[0], w, h, 0, true); err != nil {
			return GIFReport{}, err
		}
	}

	if opts.Transparency == TransparencyRequired && len(g.Image) > 1 && unsafeDisposalFrame != -1 {
		return GIFReport{}, fmt.Errorf("transparent multi-frame GIF frame %d uses unsafe disposal %d (expected DisposalBackground=2)", unsafeDisposalFrame, unsafeDisposalMethod)
	}

	return GIFReport{
		Width:           w,
		Height:          h,
		FrameCount:      len(g.Image),
		LoopCount:       g.LoopCount,
		HasTransparency: hasAnyTransparency,
		Disposals:       disposals,
	}, nil
}

func checkTransparentGhosting(canvas *image.NRGBA, frame *image.Paletted, w, h, frameIdx int, wrap bool) error {
	fb := frame.Bounds()
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			if canvas.NRGBAAt(x, y).A == 0 {
				continue
			}
			inTransparent := true
			if image.Pt(x, y).In(fb) {
				nc := color.NRGBAModel.Convert(frame.At(x, y)).(color.NRGBA)
				inTransparent = nc.A == 0
			}
			if inTransparent {
				if wrap {
					return fmt.Errorf("transparent ghosting on loop wrap-around to frame 0 at [%d, %d]", x, y)
				}
				return fmt.Errorf("transparent ghosting on frame %d at [%d, %d]", frameIdx, x, y)
			}
		}
	}
	return nil
}

func checkCanvasUniformScale(canvas *image.NRGBA, scale, frameIdx int) error {
	b := canvas.Bounds()
	nw, nh := b.Dx()/scale, b.Dy()/scale
	for by := 0; by < nh; by++ {
		sy0 := by * scale
		for bx := 0; bx < nw; bx++ {
			sx0 := bx * scale
			ref := canvas.NRGBAAt(sx0, sy0)
			if ref.A == 0 {
				ref = color.NRGBA{}
			}
			for dy := 0; dy < scale; dy++ {
				for dx := 0; dx < scale; dx++ {
					x, y := sx0+dx, sy0+dy
					cur := canvas.NRGBAAt(x, y)
					if cur.A == 0 {
						cur = color.NRGBA{}
					}
					if cur != ref {
						return fmt.Errorf("frame %d non-uniform %dx%d block at [%d, %d] (block origin [%d, %d]): got %s (alpha %d), expected %s (alpha %d)",
							frameIdx, scale, scale, x, y, sx0, sy0, FormatHexColor(cur), cur.A, FormatHexColor(ref), ref.A)
					}
				}
			}
		}
	}
	return nil
}

func checkCanvasPalette(canvas *image.NRGBA, palette *PaletteManifest, frameIdx int) error {
	b := canvas.Bounds()
	for y := 0; y < b.Dy(); y++ {
		for x := 0; x < b.Dx(); x++ {
			c := canvas.NRGBAAt(x, y)
			if c.A == 255 && !palette.Contains(c) {
				return fmt.Errorf("frame %d off-palette colour %s at [%d, %d] (palette %q)",
					frameIdx, FormatHexColor(c), x, y, palette.Name())
			}
		}
	}
	return nil
}
