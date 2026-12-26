package sprite

import (
	"encoding/json"
	"errors"
	"fmt"
	"image/color"
	"math"
	"os"
	"strings"
)

// OKLab represents a colour in Björn Ottosson's perceptual OKLab space.
type OKLab struct {
	L float64
	A float64
	B float64
}

// SRGBToLinear converts an 8-bit sRGB channel value to linear light in [0, 1].
func SRGBToLinear(v uint8) float64 {
	c := float64(v) / 255.0
	if c <= 0.04045 {
		return c / 12.92
	}
	return math.Pow((c+0.055)/1.055, 2.4)
}

// RGBToOKLab converts an 8-bit sRGB triple to OKLab using Björn Ottosson's
// published sRGB -> linear -> LMS -> OKLab matrices.
func RGBToOKLab(r, g, b uint8) OKLab {
	lr := SRGBToLinear(r)
	lg := SRGBToLinear(g)
	lb := SRGBToLinear(b)

	l := 0.4122214708*lr + 0.5363325363*lg + 0.0514459929*lb
	m := 0.2119034982*lr + 0.6806995451*lg + 0.1073969566*lb
	s := 0.0883024619*lr + 0.2817188376*lg + 0.6299787005*lb

	l_ := math.Cbrt(l)
	m_ := math.Cbrt(m)
	s_ := math.Cbrt(s)

	return OKLab{
		L: 0.2104542553*l_ + 0.7936177850*m_ - 0.0040720468*s_,
		A: 1.9779984951*l_ - 2.4285922050*m_ + 0.4505937099*s_,
		B: 0.0259040371*l_ + 0.7827717662*m_ - 0.8086757660*s_,
	}
}

// OKLabDistSq returns the squared Euclidean distance between two OKLab colours.
func OKLabDistSq(a, b OKLab) float64 {
	dl := a.L - b.L
	da := a.A - b.A
	db := a.B - b.B
	return dl*dl + da*da + db*db
}

// OKLabDistance returns the Euclidean distance between two OKLab colours.
func OKLabDistance(a, b OKLab) float64 {
	return math.Sqrt(OKLabDistSq(a, b))
}

// ParseHexColor strictly parses a lowercase or uppercase #rrggbb hex string
// into an opaque color.NRGBA value.
func ParseHexColor(s string) (color.NRGBA, error) {
	if len(s) != 7 || s[0] != '#' {
		return color.NRGBA{}, fmt.Errorf("invalid hex colour %q: expected #rrggbb", s)
	}
	r, err := parseHexByte(s[1], s[2])
	if err != nil {
		return color.NRGBA{}, fmt.Errorf("invalid hex colour %q: %w", s, err)
	}
	g, err := parseHexByte(s[3], s[4])
	if err != nil {
		return color.NRGBA{}, fmt.Errorf("invalid hex colour %q: %w", s, err)
	}
	b, err := parseHexByte(s[5], s[6])
	if err != nil {
		return color.NRGBA{}, fmt.Errorf("invalid hex colour %q: %w", s, err)
	}
	return color.NRGBA{R: r, G: g, B: b, A: 255}, nil
}

func parseHexByte(hi, lo byte) (uint8, error) {
	h, ok := fromHexNibble(hi)
	if !ok {
		return 0, fmt.Errorf("invalid hex digit %q", hi)
	}
	l, ok := fromHexNibble(lo)
	if !ok {
		return 0, fmt.Errorf("invalid hex digit %q", lo)
	}
	return (h << 4) | l, nil
}

func fromHexNibble(b byte) (uint8, bool) {
	switch {
	case b >= '0' && b <= '9':
		return b - '0', true
	case b >= 'a' && b <= 'f':
		return b - 'a' + 10, true
	case b >= 'A' && b <= 'F':
		return b - 'A' + 10, true
	default:
		return 0, false
	}
}

// FormatHexColor formats a colour's RGB channels as lowercase #rrggbb.
func FormatHexColor(c color.NRGBA) string {
	return fmt.Sprintf("#%02x%02x%02x", c.R, c.G, c.B)
}

// PaletteEntry pairs a semantic colour name with its hex string and parsed NRGBA value.
type PaletteEntry struct {
	Name  string      `json:"name"`
	Hex   string      `json:"hex"`
	Color color.NRGBA `json:"-"`
}

type paletteFileJSON struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	MaxColors   int    `json:"max_colors"`
	Colors      []struct {
		Name string `json:"name"`
		Hex  string `json:"hex"`
	} `json:"colors"`
}

// PaletteManifest is a validated, immutable palette definition.
// Its fields are unexported to guarantee invariants after construction.
type PaletteManifest struct {
	name        string
	description string
	maxColors   int
	entries     []PaletteEntry
	colors      []color.NRGBA
	labs        []OKLab
	colorSet    map[color.NRGBA]struct{}
	valid       bool
}

// NewPaletteManifest validates and constructs an immutable PaletteManifest.
func NewPaletteManifest(name, description string, maxColors int, entries []PaletteEntry) (PaletteManifest, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return PaletteManifest{}, errors.New("palette name must not be empty")
	}
	if maxColors < 1 {
		return PaletteManifest{}, fmt.Errorf("palette %q max_colors must be >= 1, got %d", name, maxColors)
	}
	if len(entries) == 0 {
		return PaletteManifest{}, fmt.Errorf("palette %q must define at least one colour", name)
	}
	if len(entries) > maxColors {
		return PaletteManifest{}, fmt.Errorf("palette %q has %d colours, exceeding max_colors %d", name, len(entries), maxColors)
	}

	copied := make([]PaletteEntry, len(entries))
	colors := make([]color.NRGBA, len(entries))
	labs := make([]OKLab, len(entries))
	colorSet := make(map[color.NRGBA]struct{}, len(entries))

	for i, e := range entries {
		ename := strings.TrimSpace(e.Name)
		if ename == "" {
			return PaletteManifest{}, fmt.Errorf("palette %q entry %d has empty name", name, i)
		}
		var c color.NRGBA
		if e.Hex != "" {
			parsed, err := ParseHexColor(strings.TrimSpace(e.Hex))
			if err != nil {
				return PaletteManifest{}, fmt.Errorf("palette %q entry %q: %w", name, ename, err)
			}
			c = parsed
		} else {
			if e.Color.A != 255 {
				return PaletteManifest{}, fmt.Errorf("palette %q entry %q must be opaque (alpha 255), got %d", name, ename, e.Color.A)
			}
			c = e.Color
		}
		if _, dup := colorSet[c]; dup {
			return PaletteManifest{}, fmt.Errorf("palette %q contains duplicate colour %s", name, FormatHexColor(c))
		}
		hex := FormatHexColor(c)
		copied[i] = PaletteEntry{Name: ename, Hex: hex, Color: c}
		colors[i] = c
		labs[i] = RGBToOKLab(c.R, c.G, c.B)
		colorSet[c] = struct{}{}
	}

	return PaletteManifest{
		name:        name,
		description: strings.TrimSpace(description),
		maxColors:   maxColors,
		entries:     copied,
		colors:      colors,
		labs:        labs,
		colorSet:    colorSet,
		valid:       true,
	}, nil
}

// LoadPaletteManifest reads, parses, and validates a JSON palette manifest file.
func LoadPaletteManifest(path string) (PaletteManifest, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return PaletteManifest{}, fmt.Errorf("read palette %q: %w", path, err)
	}
	var raw paletteFileJSON
	if err := json.Unmarshal(data, &raw); err != nil {
		return PaletteManifest{}, fmt.Errorf("parse palette %q: %w", path, err)
	}
	entries := make([]PaletteEntry, len(raw.Colors))
	for i, c := range raw.Colors {
		entries[i] = PaletteEntry{Name: c.Name, Hex: c.Hex}
	}
	return NewPaletteManifest(raw.Name, raw.Description, raw.MaxColors, entries)
}

// MergePalettes combines one or more validated palettes into a deduplicated union palette.
func MergePalettes(name string, palettes ...PaletteManifest) (PaletteManifest, error) {
	if len(palettes) == 0 {
		return PaletteManifest{}, errors.New("merge requires at least one palette")
	}
	seen := make(map[color.NRGBA]struct{})
	var entries []PaletteEntry
	for i, p := range palettes {
		if err := p.Validate(); err != nil {
			return PaletteManifest{}, fmt.Errorf("merge palette %d: %w", i, err)
		}
		for _, e := range p.entries {
			if _, ok := seen[e.Color]; ok {
				continue
			}
			seen[e.Color] = struct{}{}
			entries = append(entries, e)
		}
	}
	return NewPaletteManifest(name, "Merged palette.", len(entries), entries)
}

// Validate reports an error if the PaletteManifest is zero-valued or uninitialized.
func (p PaletteManifest) Validate() error {
	if !p.valid || len(p.entries) == 0 || len(p.colorSet) != len(p.entries) {
		return errors.New("uninitialized or invalid PaletteManifest")
	}
	return nil
}

// Name returns the palette identifier.
func (p PaletteManifest) Name() string { return p.name }

// Description returns the palette description.
func (p PaletteManifest) Description() string { return p.description }

// MaxColors returns the configured maximum colour count.
func (p PaletteManifest) MaxColors() int { return p.maxColors }

// Entries returns a defensive copy of the palette entries.
func (p PaletteManifest) Entries() []PaletteEntry {
	if len(p.entries) == 0 {
		return nil
	}
	out := make([]PaletteEntry, len(p.entries))
	copy(out, p.entries)
	return out
}

// Colors returns a defensive copy of the palette's opaque NRGBA colours.
func (p PaletteManifest) Colors() []color.NRGBA {
	if len(p.colors) == 0 {
		return nil
	}
	out := make([]color.NRGBA, len(p.colors))
	copy(out, p.colors)
	return out
}

// Contains reports whether an opaque NRGBA colour matches a palette entry exactly.
func (p PaletteManifest) Contains(c color.NRGBA) bool {
	if !p.valid || c.A != 255 {
		return false
	}
	_, ok := p.colorSet[c]
	return ok
}

// Nearest returns the closest palette colour to c in perceptual OKLab space.
// Ties break deterministically by lowest packed RGB value.
func (p PaletteManifest) Nearest(c color.NRGBA) (color.NRGBA, error) {
	if err := p.Validate(); err != nil {
		return color.NRGBA{}, err
	}
	target := RGBToOKLab(c.R, c.G, c.B)
	bestIdx := 0
	bestDist := OKLabDistSq(target, p.labs[0])
	bestRGB := packRGB(p.colors[0])
	for i := 1; i < len(p.colors); i++ {
		d := OKLabDistSq(target, p.labs[i])
		rgb := packRGB(p.colors[i])
		if d < bestDist || (d == bestDist && rgb < bestRGB) {
			bestDist = d
			bestIdx = i
			bestRGB = rgb
		}
	}
	return p.colors[bestIdx], nil
}

func (p *PaletteManifest) clonePtr() *PaletteManifest {
	if p == nil {
		return nil
	}
	entries := p.Entries()
	colors := p.Colors()
	labs := make([]OKLab, len(p.labs))
	copy(labs, p.labs)
	colorSet := make(map[color.NRGBA]struct{}, len(p.colorSet))
	for k, v := range p.colorSet {
		colorSet[k] = v
	}
	cp := PaletteManifest{
		name:        p.name,
		description: p.description,
		maxColors:   p.maxColors,
		entries:     entries,
		colors:      colors,
		labs:        labs,
		colorSet:    colorSet,
		valid:       p.valid,
	}
	return &cp
}

func packRGB(c color.NRGBA) uint32 {
	return uint32(c.R)<<16 | uint32(c.G)<<8 | uint32(c.B)
}
