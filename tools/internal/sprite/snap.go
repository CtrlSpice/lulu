package sprite

import (
	"errors"
	"fmt"
	"image"
	"image/color"
	"math"
)

// DefaultMatteThreshold is the default OKLab Euclidean distance threshold for matte stripping.
const DefaultMatteThreshold = 0.08

// SnapOptions configures contact-sheet slicing, matte removal, grid snapping,
// palette locking, and optional frozen-region preservation.
type SnapOptions struct {
	Cols           int
	Rows           int
	TargetWidth    int
	TargetHeight   int
	MatteColors    []color.NRGBA
	AutoMatte      bool
	GlobalMatte    bool
	MatteThreshold float64
	Palette        *PaletteManifest
	FreezeBase     *NativeSprite
	EditRect       image.Rectangle
}

// SnapContactSheet slices sheet into Cols x Rows cells in row-major order,
// strips matte backgrounds to binary alpha, snaps each cell to TargetWidth x
// TargetHeight using center-weighted block mode voting, and optionally preserves
// all pixels outside EditRect verbatim from FreezeBase.
func SnapContactSheet(sheet image.Image, opts SnapOptions) ([]NativeSprite, error) {
	if sheet == nil {
		return nil, errors.New("sheet image must not be nil")
	}
	if opts.Cols < 1 || opts.Rows < 1 {
		return nil, fmt.Errorf("cols and rows must be >= 1, got %dx%d", opts.Cols, opts.Rows)
	}
	if opts.TargetWidth < 1 || opts.TargetHeight < 1 {
		return nil, fmt.Errorf("target dimensions must be >= 1, got %dx%d", opts.TargetWidth, opts.TargetHeight)
	}
	if opts.Palette != nil {
		if err := opts.Palette.Validate(); err != nil {
			return nil, fmt.Errorf("snap palette: %w", err)
		}
	}
	if opts.FreezeBase != nil {
		if err := opts.FreezeBase.Validate(); err != nil {
			return nil, fmt.Errorf("freeze base: %w", err)
		}
		if opts.FreezeBase.Width() != opts.TargetWidth || opts.FreezeBase.Height() != opts.TargetHeight {
			return nil, fmt.Errorf("freeze base dimensions %dx%d do not match target %dx%d",
				opts.FreezeBase.Width(), opts.FreezeBase.Height(), opts.TargetWidth, opts.TargetHeight)
		}
		bounds := image.Rect(0, 0, opts.TargetWidth, opts.TargetHeight)
		if !opts.EditRect.Empty() && !opts.EditRect.In(bounds) {
			return nil, fmt.Errorf("edit rect %v must lie within sprite bounds %v", opts.EditRect, bounds)
		}
	}

	threshold := opts.MatteThreshold
	if threshold <= 0 {
		threshold = DefaultMatteThreshold
	}
	thresholdSq := threshold * threshold

	src := ToNRGBA(sheet)
	sw, sh := src.Bounds().Dx(), src.Bounds().Dy()
	if sw < opts.Cols || sh < opts.Rows {
		return nil, fmt.Errorf("sheet %dx%d is smaller than grid %dx%d", sw, sh, opts.Cols, opts.Rows)
	}

	out := make([]NativeSprite, 0, opts.Cols*opts.Rows)
	for row := 0; row < opts.Rows; row++ {
		y0 := row * sh / opts.Rows
		y1 := (row + 1) * sh / opts.Rows
		for col := 0; col < opts.Cols; col++ {
			x0 := col * sw / opts.Cols
			x1 := (col + 1) * sw / opts.Cols
			cell := extractSubImage(src, image.Rect(x0, y0, x1, y1))
			snapped, err := snapCell(cell, opts, thresholdSq)
			if err != nil {
				return nil, fmt.Errorf("cell [%d, %d]: %w", col, row, err)
			}
			out = append(out, snapped)
		}
	}
	return out, nil
}

func extractSubImage(src *image.NRGBA, rect image.Rectangle) *image.NRGBA {
	w, h := rect.Dx(), rect.Dy()
	out := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		so := src.PixOffset(rect.Min.X, rect.Min.Y+y)
		do := out.PixOffset(0, y)
		copy(out.Pix[do:do+w*4], src.Pix[so:so+w*4])
	}
	return out
}

func snapCell(cell *image.NRGBA, opts SnapOptions, thresholdSq float64) (NativeSprite, error) {
	cw, ch := cell.Bounds().Dx(), cell.Bounds().Dy()
	transparent := make([]bool, cw*ch)

	// Mark already-transparent / soft-alpha pixels first.
	for y := 0; y < ch; y++ {
		for x := 0; x < cw; x++ {
			if cell.Pix[cell.PixOffset(x, y)+3] < 128 {
				transparent[y*cw+x] = true
			}
		}
	}

	matteColors := make([]OKLab, 0, len(opts.MatteColors))
	for _, mc := range opts.MatteColors {
		matteColors = append(matteColors, RGBToOKLab(mc.R, mc.G, mc.B))
	}
	if len(matteColors) == 0 && opts.AutoMatte {
		matteColors = detectCornerMatte(cell, transparent, thresholdSq)
	}

	if len(matteColors) > 0 {
		matchesMatte := func(x, y int) bool {
			off := cell.PixOffset(x, y)
			lab := RGBToOKLab(cell.Pix[off], cell.Pix[off+1], cell.Pix[off+2])
			for _, ml := range matteColors {
				if OKLabDistSq(lab, ml) <= thresholdSq {
					return true
				}
			}
			return false
		}

		if opts.GlobalMatte {
			for y := 0; y < ch; y++ {
				for x := 0; x < cw; x++ {
					idx := y*cw + x
					if !transparent[idx] && matchesMatte(x, y) {
						transparent[idx] = true
					}
				}
			}
		} else {
			floodMatteFromBorders(cw, ch, transparent, matchesMatte)
		}
	}

	tw, th := opts.TargetWidth, opts.TargetHeight
	dst := image.NewNRGBA(image.Rect(0, 0, tw, th))
	for ty := 0; ty < th; ty++ {
		sy0 := ty * ch / th
		sy1 := (ty + 1) * ch / th
		if sy1 <= sy0 {
			sy1 = sy0 + 1
		}
		cy := 0.5 * float64(sy0+sy1)
		halfH := 0.5 * float64(sy1-sy0)
		for tx := 0; tx < tw; tx++ {
			sx0 := tx * cw / tw
			sx1 := (tx + 1) * cw / tw
			if sx1 <= sx0 {
				sx1 = sx0 + 1
			}
			cx := 0.5 * float64(sx0+sx1)
			halfW := 0.5 * float64(sx1-sx0)

			var transW, opaqW float64
			votes := make(map[color.NRGBA]float64)
			for sy := sy0; sy < sy1; sy++ {
				v := ((float64(sy) + 0.5) - cy) / halfH
				wy := math.Max(0.01, 1.0-math.Abs(v))
				for sx := sx0; sx < sx1; sx++ {
					u := ((float64(sx) + 0.5) - cx) / halfW
					wx := math.Max(0.01, 1.0-math.Abs(u))
					w := wx * wy
					if transparent[sy*cw+sx] {
						transW += w
						continue
					}
					opaqW += w
					off := cell.PixOffset(sx, sy)
					c := color.NRGBA{R: cell.Pix[off], G: cell.Pix[off+1], B: cell.Pix[off+2], A: 255}
					if opts.Palette != nil {
						snapped, err := opts.Palette.Nearest(c)
						if err != nil {
							return NativeSprite{}, err
						}
						c = snapped
					}
					votes[c] += w
				}
			}

			if transW >= opaqW || len(votes) == 0 {
				dst.SetNRGBA(tx, ty, color.NRGBA{})
				continue
			}

			var bestColor color.NRGBA
			bestW := -1.0
			bestRGB := uint32(0xffffffff)
			for c, w := range votes {
				rgb := packRGB(c)
				if w > bestW || (w == bestW && rgb < bestRGB) {
					bestW = w
					bestColor = c
					bestRGB = rgb
				}
			}
			dst.SetNRGBA(tx, ty, bestColor)
		}
	}

	if opts.FreezeBase != nil {
		for y := 0; y < th; y++ {
			for x := 0; x < tw; x++ {
				if !image.Pt(x, y).In(opts.EditRect) {
					dst.SetNRGBA(x, y, opts.FreezeBase.At(x, y))
				}
			}
		}
	}

	return NewNativeSprite(dst, opts.Palette)
}

func detectCornerMatte(cell *image.NRGBA, transparent []bool, thresholdSq float64) []OKLab {
	cw, ch := cell.Bounds().Dx(), cell.Bounds().Dy()
	corners := [][2]int{
		{0, 0},
		{cw - 1, 0},
		{0, ch - 1},
		{cw - 1, ch - 1},
	}
	var labs []OKLab
	transparentCorners := 0
	for _, pt := range corners {
		if transparent[pt[1]*cw+pt[0]] {
			transparentCorners++
			continue
		}
		off := cell.PixOffset(pt[0], pt[1])
		labs = append(labs, RGBToOKLab(cell.Pix[off], cell.Pix[off+1], cell.Pix[off+2]))
	}
	if transparentCorners >= 2 || len(labs) < 2 {
		return nil
	}
	// Select the opaque corner colour with the largest cluster of matching corners.
	bestIdx := 0
	bestCount := 0
	for i, a := range labs {
		count := 0
		for _, b := range labs {
			if OKLabDistSq(a, b) <= thresholdSq {
				count++
			}
		}
		if count > bestCount {
			bestCount = count
			bestIdx = i
		}
	}
	if bestCount < 2 {
		return nil
	}
	return []OKLab{labs[bestIdx]}
}

func floodMatteFromBorders(cw, ch int, transparent []bool, matchesMatte func(x, y int) bool) {
	visited := make([]bool, cw*ch)
	type pt struct{ x, y int }
	queue := make([]pt, 0, 2*(cw+ch))

	tryEnqueue := func(x, y int) {
		if x < 0 || x >= cw || y < 0 || y >= ch {
			return
		}
		idx := y*cw + x
		if visited[idx] {
			return
		}
		if transparent[idx] {
			visited[idx] = true
			queue = append(queue, pt{x, y})
			return
		}
		if matchesMatte(x, y) {
			visited[idx] = true
			transparent[idx] = true
			queue = append(queue, pt{x, y})
		}
	}

	for x := 0; x < cw; x++ {
		tryEnqueue(x, 0)
		if ch > 1 {
			tryEnqueue(x, ch-1)
		}
	}
	for y := 1; y < ch-1; y++ {
		tryEnqueue(0, y)
		if cw > 1 {
			tryEnqueue(cw-1, y)
		}
	}

	for head := 0; head < len(queue); head++ {
		p := queue[head]
		tryEnqueue(p.x-1, p.y)
		tryEnqueue(p.x+1, p.y)
		tryEnqueue(p.x, p.y-1)
		tryEnqueue(p.x, p.y+1)
	}
}

// VerifyFrozenRegion verifies that every pixel outside editRect is byte-identical
// between base and edited.
func VerifyFrozenRegion(base, edited NativeSprite, editRect image.Rectangle) error {
	if err := base.Validate(); err != nil {
		return fmt.Errorf("base sprite: %w", err)
	}
	if err := edited.Validate(); err != nil {
		return fmt.Errorf("edited sprite: %w", err)
	}
	if base.Width() != edited.Width() || base.Height() != edited.Height() {
		return fmt.Errorf("dimension mismatch: base is %dx%d, edited is %dx%d",
			base.Width(), base.Height(), edited.Width(), edited.Height())
	}
	editRect = editRect.Canon()
	bounds := image.Rect(0, 0, base.Width(), base.Height())
	if editRect.Empty() || !editRect.In(bounds) {
		return fmt.Errorf("edit rect %v must be non-empty and within sprite bounds %v", editRect, bounds)
	}
	driftCount := 0
	firstX, firstY := -1, -1
	var firstBase, firstEdit color.NRGBA
	for y := 0; y < base.Height(); y++ {
		for x := 0; x < base.Width(); x++ {
			if image.Pt(x, y).In(editRect) {
				continue
			}
			bc := base.At(x, y)
			ec := edited.At(x, y)
			if bc != ec {
				if driftCount == 0 {
					firstX, firstY = x, y
					firstBase, firstEdit = bc, ec
				}
				driftCount++
			}
		}
	}
	if driftCount > 0 {
		return fmt.Errorf("frozen region drift: %d pixel(s) changed outside %v (first at [%d, %d]: base %s alpha %d, edited %s alpha %d)",
			driftCount, editRect, firstX, firstY,
			FormatHexColor(firstBase), firstBase.A,
			FormatHexColor(firstEdit), firstEdit.A)
	}
	return nil
}
