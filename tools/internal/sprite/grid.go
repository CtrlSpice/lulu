package sprite

import (
	"bufio"
	"errors"
	"fmt"
	"image"
	"image/color"
	"io"
	"strings"
)

// ParseLetterGrid parses a letter-grid sprite definition consisting of
// key=#rrggbb header lines (ignoring blank lines and # comments) followed by
// equal-width pixel rows where '.' denotes transparency.
func ParseLetterGrid(r io.Reader) (NativeSprite, error) {
	palette := make(map[rune]color.NRGBA)
	var rows []string

	scanner := bufio.NewScanner(r)
	lineNum := 0
	inRows := false
	for scanner.Scan() {
		lineNum++
		line := strings.TrimRight(scanner.Text(), "\r")
		if len(line) == 0 || strings.HasPrefix(line, "#") {
			continue
		}

		if key, hex, ok := parseGridHeader(line); ok {
			if inRows {
				return NativeSprite{}, fmt.Errorf("line %d: palette header %q appears after pixel rows", lineNum, line)
			}
			if key == '.' {
				return NativeSprite{}, fmt.Errorf("line %d: '.' is reserved for transparency", lineNum)
			}
			c, err := ParseHexColor(hex)
			if err != nil {
				return NativeSprite{}, fmt.Errorf("line %d: %w", lineNum, err)
			}
			palette[key] = c
			continue
		}

		inRows = true
		rows = append(rows, line)
	}
	if err := scanner.Err(); err != nil {
		return NativeSprite{}, fmt.Errorf("read letter grid: %w", err)
	}
	if len(rows) == 0 {
		return NativeSprite{}, errors.New("letter grid contains no pixel rows")
	}

	width := len([]rune(rows[0]))
	if width == 0 {
		return NativeSprite{}, errors.New("letter grid rows must not be empty")
	}
	height := len(rows)
	img := image.NewNRGBA(image.Rect(0, 0, width, height))

	for y, row := range rows {
		runes := []rune(row)
		if len(runes) != width {
			return NativeSprite{}, fmt.Errorf("row %d has %d columns, expected %d", y, len(runes), width)
		}
		for x, ch := range runes {
			if ch == '.' {
				continue
			}
			c, ok := palette[ch]
			if !ok {
				return NativeSprite{}, fmt.Errorf("row %d col %d: unknown pixel key %q", y, x, ch)
			}
			img.SetNRGBA(x, y, c)
		}
	}

	return NewNativeSprite(img, nil)
}

func parseGridHeader(line string) (rune, string, bool) {
	runes := []rune(line)
	if len(runes) < 3 || runes[1] != '=' {
		return 0, "", false
	}
	if runes[0] == ' ' || runes[0] == '\t' {
		return 0, "", false
	}
	hex := string(runes[2:])
	if !strings.HasPrefix(hex, "#") {
		return 0, "", false
	}
	return runes[0], hex, true
}

// RenderGridWithBackground renders a NativeSprite using integer nearest-neighbour
// scaling onto either a solid background colour or transparency when bg is nil.
func RenderGridWithBackground(sprite NativeSprite, scale int, bg *color.NRGBA) (*image.NRGBA, error) {
	if err := sprite.Validate(); err != nil {
		return nil, err
	}
	if scale < 1 {
		return nil, fmt.Errorf("scale must be >= 1, got %d", scale)
	}
	w, h := sprite.Width()*scale, sprite.Height()*scale
	out := image.NewNRGBA(image.Rect(0, 0, w, h))
	if bg != nil {
		fill := color.NRGBA{R: bg.R, G: bg.G, B: bg.B, A: 255}
		fillRect(out, image.Rect(0, 0, w, h), fill)
	}
	blitNearest(out, sprite, 0, 0, scale)
	return out, nil
}
