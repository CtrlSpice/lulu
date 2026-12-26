package sprite

import (
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/gif"
	"image/png"
	"io"
	"math"
	"sort"
)

// GIFOptions configures animated GIF encoding.
type GIFOptions struct {
	Scale      int
	FPS        float64
	DelaysMS   []int
	LoopCount  int
	Background *color.NRGBA
}

// EncodePNG writes img as a PNG stream.
func EncodePNG(w io.Writer, img image.Image) error {
	if img == nil {
		return errors.New("image must not be nil")
	}
	return png.Encode(w, img)
}

func computeFrameDelaysCS(frameCount int, opts GIFOptions) ([]int, error) {
	if len(opts.DelaysMS) > 0 {
		if len(opts.DelaysMS) != frameCount {
			return nil, fmt.Errorf("delays count %d does not match frame count %d", len(opts.DelaysMS), frameCount)
		}
		delays := make([]int, frameCount)
		for i, ms := range opts.DelaysMS {
			if ms < 0 {
				return nil, fmt.Errorf("frame %d delay must be non-negative, got %d ms", i, ms)
			}
			cs := int(math.Round(float64(ms) / 10.0))
			if cs < 1 && ms > 0 {
				cs = 1
			}
			delays[i] = cs
		}
		return delays, nil
	}

	delays := make([]int, frameCount)
	if opts.FPS > 0 {
		for i := 0; i < frameCount; i++ {
			prev := int(math.Round(float64(i) * 100.0 / opts.FPS))
			next := int(math.Round(float64(i+1) * 100.0 / opts.FPS))
			cs := next - prev
			if cs < 1 {
				cs = 1
			}
			delays[i] = cs
		}
		return delays, nil
	}

	for i := range delays {
		delays[i] = 10
	}
	return delays, nil
}

func validateGIFInputs(frames []NativeSprite, opts GIFOptions) (nw, nh, scale int, err error) {
	if len(frames) == 0 {
		return 0, 0, 0, errors.New("at least one frame is required")
	}
	for i, f := range frames {
		if err := f.Validate(); err != nil {
			return 0, 0, 0, fmt.Errorf("frame %d: %w", i, err)
		}
	}
	nw, nh = frames[0].Width(), frames[0].Height()
	for i := 1; i < len(frames); i++ {
		if frames[i].Width() != nw || frames[i].Height() != nh {
			return 0, 0, 0, fmt.Errorf("frame %d dimensions %dx%d do not match frame 0 dimensions %dx%d",
				i, frames[i].Width(), frames[i].Height(), nw, nh)
		}
	}
	scale = opts.Scale
	if scale == 0 {
		scale = 4
	}
	if scale < 1 {
		return 0, 0, 0, fmt.Errorf("scale must be >= 1, got %d", scale)
	}
	return nw, nh, scale, nil
}

// EncodeTransparentGIF encodes native sprite frames as a crisp integer-scaled
// transparent animated GIF. Palette index 0 is always reserved as transparent
// {0,0,0,0} so opaque dark inks can never collide with transparency, and every
// frame uses DisposalBackground to prevent ghosting.
func EncodeTransparentGIF(w io.Writer, frames []NativeSprite, opts GIFOptions) error {
	nw, nh, scale, err := validateGIFInputs(frames, opts)
	if err != nil {
		return err
	}
	delays, err := computeFrameDelaysCS(len(frames), opts)
	if err != nil {
		return err
	}

	colorSet := make(map[color.NRGBA]struct{})
	for _, f := range frames {
		for _, c := range f.UniqueColors() {
			colorSet[c] = struct{}{}
		}
	}
	if len(colorSet) > 255 {
		return fmt.Errorf("transparent GIF supports at most 255 opaque colours, got %d", len(colorSet))
	}

	unique := make([]color.NRGBA, 0, len(colorSet))
	for c := range colorSet {
		unique = append(unique, c)
	}
	sort.Slice(unique, func(i, j int) bool {
		return packRGB(unique[i]) < packRGB(unique[j])
	})

	pal := make(color.Palette, 1+len(unique))
	pal[0] = color.RGBA{R: 0, G: 0, B: 0, A: 0}
	indexByColor := make(map[color.NRGBA]uint8, len(unique))
	for i, c := range unique {
		pal[i+1] = color.RGBA{R: c.R, G: c.G, B: c.B, A: 255}
		indexByColor[c] = uint8(i + 1)
	}

	sw, sh := nw*scale, nh*scale
	palettedFrames := make([]*image.Paletted, len(frames))
	disposals := make([]byte, len(frames))
	for fi, f := range frames {
		pf := image.NewPaletted(image.Rect(0, 0, sw, sh), pal)
		for y := 0; y < nh; y++ {
			for x := 0; x < nw; x++ {
				c := f.At(x, y)
				var idx uint8
				if c.A == 255 {
					idx = indexByColor[c]
				}
				for dy := 0; dy < scale; dy++ {
					rowOff := pf.PixOffset(x*scale, y*scale+dy)
					for dx := 0; dx < scale; dx++ {
						pf.Pix[rowOff+dx] = idx
					}
				}
			}
		}
		palettedFrames[fi] = pf
		disposals[fi] = gif.DisposalBackground
	}

	g := &gif.GIF{
		Image:           palettedFrames,
		Delay:           delays,
		LoopCount:       opts.LoopCount,
		Disposal:        disposals,
		BackgroundIndex: 0,
		Config: image.Config{
			ColorModel: pal,
			Width:      sw,
			Height:     sh,
		},
	}
	return gif.EncodeAll(w, g)
}

// EncodeOpaqueGIF renders native sprite frames over opts.Background and encodes
// them as a crisp integer-scaled opaque animated GIF.
func EncodeOpaqueGIF(w io.Writer, frames []NativeSprite, opts GIFOptions) error {
	if opts.Background == nil {
		return errors.New("opaque GIF requires a non-nil Background colour")
	}
	nw, nh, scale, err := validateGIFInputs(frames, opts)
	if err != nil {
		return err
	}
	delays, err := computeFrameDelaysCS(len(frames), opts)
	if err != nil {
		return err
	}

	bg := color.NRGBA{R: opts.Background.R, G: opts.Background.G, B: opts.Background.B, A: 255}
	colorSet := map[color.NRGBA]struct{}{bg: {}}
	for _, f := range frames {
		for _, c := range f.UniqueColors() {
			colorSet[c] = struct{}{}
		}
	}
	if len(colorSet) > 256 {
		return fmt.Errorf("opaque GIF supports at most 256 colours, got %d", len(colorSet))
	}

	unique := make([]color.NRGBA, 0, len(colorSet))
	for c := range colorSet {
		if c != bg {
			unique = append(unique, c)
		}
	}
	sort.Slice(unique, func(i, j int) bool {
		return packRGB(unique[i]) < packRGB(unique[j])
	})

	pal := make(color.Palette, 1+len(unique))
	pal[0] = color.RGBA{R: bg.R, G: bg.G, B: bg.B, A: 255}
	indexByColor := make(map[color.NRGBA]uint8, len(unique)+1)
	indexByColor[bg] = 0
	for i, c := range unique {
		pal[i+1] = color.RGBA{R: c.R, G: c.G, B: c.B, A: 255}
		indexByColor[c] = uint8(i + 1)
	}

	sw, sh := nw*scale, nh*scale
	palettedFrames := make([]*image.Paletted, len(frames))
	disposals := make([]byte, len(frames))
	for fi, f := range frames {
		pf := image.NewPaletted(image.Rect(0, 0, sw, sh), pal)
		for y := 0; y < nh; y++ {
			for x := 0; x < nw; x++ {
				c := f.At(x, y)
				idx := uint8(0)
				if c.A == 255 {
					idx = indexByColor[c]
				}
				for dy := 0; dy < scale; dy++ {
					rowOff := pf.PixOffset(x*scale, y*scale+dy)
					for dx := 0; dx < scale; dx++ {
						pf.Pix[rowOff+dx] = idx
					}
				}
			}
		}
		palettedFrames[fi] = pf
		disposals[fi] = gif.DisposalNone
	}

	g := &gif.GIF{
		Image:           palettedFrames,
		Delay:           delays,
		LoopCount:       opts.LoopCount,
		Disposal:        disposals,
		BackgroundIndex: 0,
		Config: image.Config{
			ColorModel: pal,
			Width:      sw,
			Height:     sh,
		},
	}
	return gif.EncodeAll(w, g)
}

// RenderPreviewSheet renders sprites in two horizontal rows: top over night,
// bottom over day, with crisp nearest-neighbour scaling and uniform padding.
func RenderPreviewSheet(sprites []NativeSprite, scale int, night, day color.NRGBA) (*image.NRGBA, error) {
	if len(sprites) == 0 {
		return nil, errors.New("at least one sprite is required")
	}
	if scale < 1 {
		return nil, fmt.Errorf("scale must be >= 1, got %d", scale)
	}
	for i, s := range sprites {
		if err := s.Validate(); err != nil {
			return nil, fmt.Errorf("sprite %d: %w", i, err)
		}
	}
	nw, nh := sprites[0].Width(), sprites[0].Height()
	for i := 1; i < len(sprites); i++ {
		if sprites[i].Width() != nw || sprites[i].Height() != nh {
			return nil, fmt.Errorf("sprite %d dimensions %dx%d do not match sprite 0 dimensions %dx%d",
				i, sprites[i].Width(), sprites[i].Height(), nw, nh)
		}
	}

	cw, ch := nw*scale, nh*scale
	pad := 4 * scale
	if pad < 8 {
		pad = 8
	}
	totalW := len(sprites)*cw + (len(sprites)+1)*pad
	rowH := ch + 2*pad
	totalH := 2 * rowH

	sheet := image.NewNRGBA(image.Rect(0, 0, totalW, totalH))
	nightOpaque := color.NRGBA{R: night.R, G: night.G, B: night.B, A: 255}
	dayOpaque := color.NRGBA{R: day.R, G: day.G, B: day.B, A: 255}

	fillRect(sheet, image.Rect(0, 0, totalW, rowH), nightOpaque)
	fillRect(sheet, image.Rect(0, rowH, totalW, totalH), dayOpaque)

	for i, s := range sprites {
		ox := pad + i*(cw+pad)
		blitNearest(sheet, s, ox, pad, scale)
		blitNearest(sheet, s, ox, rowH+pad, scale)
	}
	return sheet, nil
}

func fillRect(dst *image.NRGBA, r image.Rectangle, c color.NRGBA) {
	for y := r.Min.Y; y < r.Max.Y; y++ {
		for x := r.Min.X; x < r.Max.X; x++ {
			dst.SetNRGBA(x, y, c)
		}
	}
}

func blitNearest(dst *image.NRGBA, src NativeSprite, ox, oy, scale int) {
	for y := 0; y < src.Height(); y++ {
		for x := 0; x < src.Width(); x++ {
			c := src.At(x, y)
			if c.A == 0 {
				continue
			}
			for dy := 0; dy < scale; dy++ {
				rowOff := dst.PixOffset(ox+x*scale, oy+y*scale+dy)
				for dx := 0; dx < scale; dx++ {
					off := rowOff + dx*4
					dst.Pix[off] = c.R
					dst.Pix[off+1] = c.G
					dst.Pix[off+2] = c.B
					dst.Pix[off+3] = 255
				}
			}
		}
	}
}
