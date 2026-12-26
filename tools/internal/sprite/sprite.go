package sprite

import (
	"errors"
	"fmt"
	"image"
	"image/color"
	"sort"
)

// ToNRGBA converts any image.Image into a freshly allocated, un-premultiplied
// *image.NRGBA with origin (0, 0).
func ToNRGBA(img image.Image) *image.NRGBA {
	b := img.Bounds()
	w, h := b.Dx(), b.Dy()
	out := image.NewNRGBA(image.Rect(0, 0, w, h))
	if src, ok := img.(*image.NRGBA); ok {
		for y := 0; y < h; y++ {
			so := src.PixOffset(b.Min.X, b.Min.Y+y)
			do := out.PixOffset(0, y)
			copy(out.Pix[do:do+w*4], src.Pix[so:so+w*4])
		}
		return out
	}
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			c := color.NRGBAModel.Convert(img.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA)
			out.SetNRGBA(x, y, c)
		}
	}
	return out
}

func cloneNRGBA(src *image.NRGBA) *image.NRGBA {
	if src == nil {
		return nil
	}
	b := src.Bounds()
	out := image.NewNRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	for y := 0; y < b.Dy(); y++ {
		so := src.PixOffset(b.Min.X, b.Min.Y+y)
		do := out.PixOffset(0, y)
		copy(out.Pix[do:do+b.Dx()*4], src.Pix[so:so+b.Dx()*4])
	}
	return out
}

// NativeSprite is a validated, immutable 1x pixel-art sprite with binary alpha
// (0 or 255) and optional palette lock. Zero-alpha pixels are normalized to {0,0,0,0}.
type NativeSprite struct {
	img     *image.NRGBA
	palette *PaletteManifest
	valid   bool
}

// NewNativeSprite validates src and returns an immutable NativeSprite copy.
// If palette is non-nil, every opaque pixel must belong to palette.
func NewNativeSprite(src image.Image, palette *PaletteManifest) (NativeSprite, error) {
	if src == nil {
		return NativeSprite{}, errors.New("sprite image must not be nil")
	}
	b := src.Bounds()
	if b.Dx() <= 0 || b.Dy() <= 0 {
		return NativeSprite{}, fmt.Errorf("sprite dimensions must be positive, got %dx%d", b.Dx(), b.Dy())
	}
	if palette != nil {
		if err := palette.Validate(); err != nil {
			return NativeSprite{}, fmt.Errorf("native sprite palette: %w", err)
		}
	}

	img := ToNRGBA(src)
	w, h := b.Dx(), b.Dy()
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			off := img.PixOffset(x, y)
			r, g, bl, a := img.Pix[off], img.Pix[off+1], img.Pix[off+2], img.Pix[off+3]
			if a != 0 && a != 255 {
				return NativeSprite{}, fmt.Errorf("semi-transparent alpha %d at [%d, %d] (expected 0 or 255)", a, x, y)
			}
			if a == 0 {
				img.Pix[off], img.Pix[off+1], img.Pix[off+2], img.Pix[off+3] = 0, 0, 0, 0
				continue
			}
			if palette != nil {
				c := color.NRGBA{R: r, G: g, B: bl, A: 255}
				if !palette.Contains(c) {
					return NativeSprite{}, fmt.Errorf("off-palette colour %s at [%d, %d] (palette %q)", FormatHexColor(c), x, y, palette.Name())
				}
			}
		}
	}

	return NativeSprite{
		img:     img,
		palette: palette.clonePtr(),
		valid:   true,
	}, nil
}

// Validate reports an error if s is zero-valued or uninitialized.
func (s NativeSprite) Validate() error {
	if !s.valid || s.img == nil || s.img.Bounds().Dx() <= 0 || s.img.Bounds().Dy() <= 0 {
		return errors.New("uninitialized or invalid NativeSprite")
	}
	return nil
}

// Width returns the sprite width in native pixels.
func (s NativeSprite) Width() int {
	if s.img == nil {
		return 0
	}
	return s.img.Bounds().Dx()
}

// Height returns the sprite height in native pixels.
func (s NativeSprite) Height() int {
	if s.img == nil {
		return 0
	}
	return s.img.Bounds().Dy()
}

// Bounds returns the sprite rectangle rooted at (0, 0).
func (s NativeSprite) Bounds() image.Rectangle {
	if s.img == nil {
		return image.Rectangle{}
	}
	return s.img.Bounds()
}

// At returns the un-premultiplied NRGBA pixel at (x, y), or transparent if out of bounds.
func (s NativeSprite) At(x, y int) color.NRGBA {
	if !s.valid || s.img == nil || !image.Pt(x, y).In(s.img.Bounds()) {
		return color.NRGBA{}
	}
	return s.img.NRGBAAt(x, y)
}

// Image returns a defensive clone of the underlying NRGBA pixels.
func (s NativeSprite) Image() *image.NRGBA {
	return cloneNRGBA(s.img)
}

// Palette returns a defensive copy of the sprite's locked palette, or nil if unlocked.
func (s NativeSprite) Palette() *PaletteManifest {
	return s.palette.clonePtr()
}

// UniqueColors returns sorted unique opaque colours present in the sprite.
func (s NativeSprite) UniqueColors() []color.NRGBA {
	if !s.valid || s.img == nil {
		return nil
	}
	seen := make(map[color.NRGBA]struct{})
	b := s.img.Bounds()
	for y := 0; y < b.Dy(); y++ {
		for x := 0; x < b.Dx(); x++ {
			c := s.img.NRGBAAt(x, y)
			if c.A == 255 {
				seen[c] = struct{}{}
			}
		}
	}
	out := make([]color.NRGBA, 0, len(seen))
	for c := range seen {
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool {
		return packRGB(out[i]) < packRGB(out[j])
	})
	return out
}

// ScaledExport is a validated, immutable integer-scaled nearest-neighbour sprite export.
type ScaledExport struct {
	img          *image.NRGBA
	scale        int
	nativeWidth  int
	nativeHeight int
	valid        bool
}

// NewScaledExport validates that src has dimensions divisible by scale (>= 2),
// binary alpha (0 or 255), 100% uniform scale x scale blocks, and optional palette membership.
func NewScaledExport(src image.Image, scale int, palette *PaletteManifest) (ScaledExport, error) {
	if src == nil {
		return ScaledExport{}, errors.New("scaled export image must not be nil")
	}
	if scale < 2 {
		return ScaledExport{}, fmt.Errorf("scale must be >= 2, got %d", scale)
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= 0 || h <= 0 {
		return ScaledExport{}, fmt.Errorf("scaled export dimensions must be positive, got %dx%d", w, h)
	}
	if w%scale != 0 || h%scale != 0 {
		return ScaledExport{}, fmt.Errorf("dimensions %dx%d are not divisible by scale %d", w, h, scale)
	}
	if palette != nil {
		if err := palette.Validate(); err != nil {
			return ScaledExport{}, fmt.Errorf("scaled export palette: %w", err)
		}
	}

	img := ToNRGBA(src)
	nw, nh := w/scale, h/scale
	for by := 0; by < nh; by++ {
		sy0 := by * scale
		for bx := 0; bx < nw; bx++ {
			sx0 := bx * scale
			ref := img.NRGBAAt(sx0, sy0)
			if ref.A != 0 && ref.A != 255 {
				return ScaledExport{}, fmt.Errorf("semi-transparent alpha %d at [%d, %d] (expected 0 or 255)", ref.A, sx0, sy0)
			}
			if ref.A == 0 {
				ref = color.NRGBA{}
			} else if palette != nil && !palette.Contains(ref) {
				return ScaledExport{}, fmt.Errorf("off-palette colour %s at [%d, %d] (palette %q)", FormatHexColor(ref), sx0, sy0, palette.Name())
			}

			for dy := 0; dy < scale; dy++ {
				for dx := 0; dx < scale; dx++ {
					x, y := sx0+dx, sy0+dy
					off := img.PixOffset(x, y)
					r, g, bl, a := img.Pix[off], img.Pix[off+1], img.Pix[off+2], img.Pix[off+3]
					if a != 0 && a != 255 {
						return ScaledExport{}, fmt.Errorf("semi-transparent alpha %d at [%d, %d] (expected 0 or 255)", a, x, y)
					}
					var cur color.NRGBA
					if a == 0 {
						img.Pix[off], img.Pix[off+1], img.Pix[off+2], img.Pix[off+3] = 0, 0, 0, 0
						cur = color.NRGBA{}
					} else {
						cur = color.NRGBA{R: r, G: g, B: bl, A: 255}
						if palette != nil && !palette.Contains(cur) {
							return ScaledExport{}, fmt.Errorf("off-palette colour %s at [%d, %d] (palette %q)", FormatHexColor(cur), x, y, palette.Name())
						}
					}
					if cur != ref {
						return ScaledExport{}, fmt.Errorf("non-uniform %dx%d block at [%d, %d] (block origin [%d, %d]): got %s (alpha %d), expected %s (alpha %d)",
							scale, scale, x, y, sx0, sy0, FormatHexColor(cur), cur.A, FormatHexColor(ref), ref.A)
					}
				}
			}
		}
	}

	return ScaledExport{
		img:          img,
		scale:        scale,
		nativeWidth:  nw,
		nativeHeight: nh,
		valid:        true,
	}, nil
}

// ExportScale deterministically upscales a NativeSprite by an integer nearest-neighbour factor.
func ExportScale(native NativeSprite, scale int) (ScaledExport, error) {
	if err := native.Validate(); err != nil {
		return ScaledExport{}, err
	}
	if scale < 2 {
		return ScaledExport{}, fmt.Errorf("scale must be >= 2, got %d", scale)
	}
	nw, nh := native.Width(), native.Height()
	out := image.NewNRGBA(image.Rect(0, 0, nw*scale, nh*scale))
	for y := 0; y < nh; y++ {
		for x := 0; x < nw; x++ {
			c := native.At(x, y)
			for dy := 0; dy < scale; dy++ {
				rowOff := out.PixOffset(x*scale, y*scale+dy)
				for dx := 0; dx < scale; dx++ {
					off := rowOff + dx*4
					out.Pix[off] = c.R
					out.Pix[off+1] = c.G
					out.Pix[off+2] = c.B
					out.Pix[off+3] = c.A
				}
			}
		}
	}
	return ScaledExport{
		img:          out,
		scale:        scale,
		nativeWidth:  nw,
		nativeHeight: nh,
		valid:        true,
	}, nil
}

// Native losslessly downsamples a ScaledExport back to its 1x NativeSprite.
func (e ScaledExport) Native() (NativeSprite, error) {
	if err := e.Validate(); err != nil {
		return NativeSprite{}, err
	}
	out := image.NewNRGBA(image.Rect(0, 0, e.nativeWidth, e.nativeHeight))
	for y := 0; y < e.nativeHeight; y++ {
		for x := 0; x < e.nativeWidth; x++ {
			c := e.img.NRGBAAt(x*e.scale, y*e.scale)
			out.SetNRGBA(x, y, c)
		}
	}
	return NewNativeSprite(out, nil)
}

// VerifyScaledPair asserts that native and scaled have matching native dimensions
// and 100% identical pixels across every coordinate.
func VerifyScaledPair(native NativeSprite, scaled ScaledExport) error {
	if err := native.Validate(); err != nil {
		return fmt.Errorf("native sprite: %w", err)
	}
	if err := scaled.Validate(); err != nil {
		return fmt.Errorf("scaled export: %w", err)
	}
	if native.Width() != scaled.nativeWidth || native.Height() != scaled.nativeHeight {
		return fmt.Errorf("dimension mismatch: native is %dx%d, scaled downsamples to %dx%d",
			native.Width(), native.Height(), scaled.nativeWidth, scaled.nativeHeight)
	}
	for y := 0; y < native.Height(); y++ {
		for x := 0; x < native.Width(); x++ {
			nc := native.At(x, y)
			sc := scaled.img.NRGBAAt(x*scaled.scale, y*scaled.scale)
			if sc.A == 0 {
				sc = color.NRGBA{}
			}
			if nc != sc {
				return fmt.Errorf("pair drift at native [%d, %d]: native is %s (alpha %d), scaled is %s (alpha %d)",
					x, y, FormatHexColor(nc), nc.A, FormatHexColor(sc), sc.A)
			}
		}
	}
	return nil
}

// Validate reports an error if e is zero-valued or uninitialized.
func (e ScaledExport) Validate() error {
	if !e.valid || e.img == nil || e.scale < 2 || e.nativeWidth <= 0 || e.nativeHeight <= 0 {
		return errors.New("uninitialized or invalid ScaledExport")
	}
	return nil
}

// Width returns the upscaled image width in pixels.
func (e ScaledExport) Width() int {
	if e.img == nil {
		return 0
	}
	return e.img.Bounds().Dx()
}

// Height returns the upscaled image height in pixels.
func (e ScaledExport) Height() int {
	if e.img == nil {
		return 0
	}
	return e.img.Bounds().Dy()
}

// Scale returns the integer nearest-neighbour upscale factor.
func (e ScaledExport) Scale() int { return e.scale }

// NativeWidth returns the downsampled native width.
func (e ScaledExport) NativeWidth() int { return e.nativeWidth }

// NativeHeight returns the downsampled native height.
func (e ScaledExport) NativeHeight() int { return e.nativeHeight }

// Image returns a defensive clone of the underlying NRGBA pixels.
func (e ScaledExport) Image() *image.NRGBA {
	return cloneNRGBA(e.img)
}

// ValidateSheetPNG checks positive dimensions, optional exact size, binary alpha
// (0 or 255), and optional palette membership on a contact or overview sheet PNG.
func ValidateSheetPNG(src image.Image, expectedW, expectedH int, palette *PaletteManifest) error {
	if src == nil {
		return errors.New("sheet image must not be nil")
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= 0 || h <= 0 {
		return fmt.Errorf("sheet dimensions must be positive, got %dx%d", w, h)
	}
	if expectedW > 0 && w != expectedW {
		return fmt.Errorf("expected width %d, got %d", expectedW, w)
	}
	if expectedH > 0 && h != expectedH {
		return fmt.Errorf("expected height %d, got %d", expectedH, h)
	}
	if palette != nil {
		if err := palette.Validate(); err != nil {
			return fmt.Errorf("sheet palette: %w", err)
		}
	}

	img := ToNRGBA(src)
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			off := img.PixOffset(x, y)
			r, g, bl, a := img.Pix[off], img.Pix[off+1], img.Pix[off+2], img.Pix[off+3]
			if a != 0 && a != 255 {
				return fmt.Errorf("semi-transparent alpha %d at [%d, %d] (expected 0 or 255)", a, x, y)
			}
			if a == 255 && palette != nil {
				c := color.NRGBA{R: r, G: g, B: bl, A: 255}
				if !palette.Contains(c) {
					return fmt.Errorf("off-palette colour %s at [%d, %d] (palette %q)", FormatHexColor(c), x, y, palette.Name())
				}
			}
		}
	}
	return nil
}
