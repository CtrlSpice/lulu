package sprite

import (
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

var numberWords = map[string]int{
	"zero":      0,
	"one":       1,
	"two":       2,
	"three":     3,
	"four":      4,
	"five":      5,
	"six":       6,
	"seven":     7,
	"eight":     8,
	"nine":      9,
	"ten":       10,
	"eleven":    11,
	"twelve":    12,
	"thirteen":  13,
	"fourteen":  14,
	"fifteen":   15,
	"sixteen":   16,
	"seventeen": 17,
	"eighteen":  18,
	"nineteen":  19,
	"twenty":    20,
	"thirty":    30,
}

// CheckMarkdownDocs verifies every *.md file under root (excluding .git) for
// broken relative links/images (ignoring fenced and inline code) and validates
// declarative gallery directory coverage and count phrases.
func CheckMarkdownDocs(root string, galleries []GalleryRule) (int, []error) {
	absRoot, err := filepath.Abs(root)
	if err != nil {
		return 0, []error{fmt.Errorf("resolve root %q: %w", root, err)}
	}

	var mdFiles []string
	err = filepath.WalkDir(absRoot, func(p string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			if d.Name() == ".git" {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.EqualFold(filepath.Ext(d.Name()), ".md") {
			mdFiles = append(mdFiles, p)
		}
		return nil
	})
	if err != nil {
		return 0, []error{fmt.Errorf("walk markdown files: %w", err)}
	}
	sort.Strings(mdFiles)

	var errs []error
	// Map rel Markdown path -> list of resolved absolute link targets.
	docLinks := make(map[string][]string, len(mdFiles))
	docStripped := make(map[string]string, len(mdFiles))

	for _, mdPath := range mdFiles {
		relMD, _ := filepath.Rel(absRoot, mdPath)
		relMD = filepath.ToSlash(relMD)
		data, err := os.ReadFile(mdPath)
		if err != nil {
			errs = append(errs, fmt.Errorf("%s: read file: %w", relMD, err))
			continue
		}
		stripped := stripMarkdownCode(string(data))
		docStripped[relMD] = stripped
		targets := extractMarkdownLinks(stripped)

		baseDir := filepath.Dir(mdPath)
		for _, rawTarget := range targets {
			clean := cleanLinkTarget(rawTarget)
			if clean == "" {
				continue
			}
			unescaped, err := url.PathUnescape(clean)
			if err != nil {
				unescaped = clean
			}
			resolved := filepath.Clean(filepath.Join(baseDir, filepath.FromSlash(unescaped)))
			relToRoot, err := filepath.Rel(absRoot, resolved)
			if err != nil || relToRoot == ".." || strings.HasPrefix(relToRoot, ".."+string(os.PathSeparator)) {
				errs = append(errs, fmt.Errorf("%s: relative link %q escapes repository root", relMD, rawTarget))
				continue
			}
			if _, err := os.Stat(resolved); err != nil {
				errs = append(errs, fmt.Errorf("%s: broken link target %q", relMD, rawTarget))
				continue
			}
			docLinks[relMD] = append(docLinks[relMD], resolved)
		}
	}

	for _, g := range galleries {
		mdRel := filepath.ToSlash(filepath.Clean(g.Markdown))
		stripped, ok := docStripped[mdRel]
		if !ok {
			errs = append(errs, fmt.Errorf("%s: gallery %q markdown file not found", mdRel, g.Label))
			continue
		}
		dirAbs := filepath.Join(absRoot, filepath.FromSlash(g.Dir))
		entries, err := os.ReadDir(dirAbs)
		if err != nil {
			errs = append(errs, fmt.Errorf("%s: gallery %q read dir %q: %w", mdRel, g.Label, g.Dir, err))
			continue
		}

		countExcl := makeSet(g.CountExcludeDirs)
		linkExcl := makeSet(g.LinkExcludeDirs)
		var countDirs, linkDirs []string
		for _, e := range entries {
			if !e.IsDir() || strings.HasPrefix(e.Name(), ".") {
				continue
			}
			if !countExcl[e.Name()] {
				countDirs = append(countDirs, e.Name())
			}
			if !linkExcl[e.Name()] {
				linkDirs = append(linkDirs, e.Name())
			}
		}
		sort.Strings(countDirs)
		sort.Strings(linkDirs)

		if g.RequireAllSubdirsLink {
			links := docLinks[mdRel]
			for _, sub := range linkDirs {
				subAbs := filepath.Join(dirAbs, sub)
				subPrefix := subAbs + string(os.PathSeparator)
				linked := false
				for _, t := range links {
					if t == subAbs || strings.HasPrefix(t, subPrefix) {
						linked = true
						break
					}
				}
				if !linked {
					errs = append(errs, fmt.Errorf("%s: gallery %q missing link to subdirectory %q", mdRel, g.Label, filepath.ToSlash(filepath.Join(g.Dir, sub))))
				}
			}
		}

		actualCount := len(countDirs)
		for _, pat := range g.CountPatterns {
			re, err := regexp.Compile(pat)
			if err != nil {
				errs = append(errs, fmt.Errorf("%s: gallery %q invalid count pattern %q: %w", mdRel, g.Label, pat, err))
				continue
			}
			matches := re.FindAllStringSubmatch(stripped, -1)
			if len(matches) == 0 {
				errs = append(errs, fmt.Errorf("%s: gallery %q count pattern %q matched nothing (expected count %d)", mdRel, g.Label, pat, actualCount))
				continue
			}
			for _, m := range matches {
				if len(m) < 2 {
					continue
				}
				docCount, ok := parseCountToken(m[1])
				if !ok {
					errs = append(errs, fmt.Errorf("%s: gallery %q unrecognized count word %q in %q (expected %d)", mdRel, g.Label, m[1], m[0], actualCount))
					continue
				}
				if docCount != actualCount {
					errs = append(errs, fmt.Errorf("%s: gallery %q count mismatch in %q: documented %d, actual %d", mdRel, g.Label, m[0], docCount, actualCount))
				}
			}
		}
	}

	return len(mdFiles), errs
}

func makeSet(items []string) map[string]bool {
	m := make(map[string]bool, len(items))
	for _, s := range items {
		m[s] = true
	}
	return m
}

func parseCountToken(tok string) (int, bool) {
	tok = strings.ToLower(strings.TrimSpace(tok))
	if n, err := strconv.Atoi(tok); err == nil {
		return n, true
	}
	n, ok := numberWords[tok]
	return n, ok
}

func stripMarkdownCode(src string) string {
	lines := strings.Split(src, "\n")
	var outLines []string
	var fenceChar byte
	fenceLen := 0

	for _, line := range lines {
		trimmed := strings.TrimLeft(line, " \t")
		if fenceLen > 0 {
			if countLeadingByte(trimmed, fenceChar) >= fenceLen && strings.TrimSpace(trimmed[countLeadingByte(trimmed, fenceChar):]) == "" {
				fenceLen = 0
				fenceChar = 0
			}
			outLines = append(outLines, "")
			continue
		}
		if len(trimmed) >= 3 && (trimmed[0] == '`' || trimmed[0] == '~') {
			n := countLeadingByte(trimmed, trimmed[0])
			if n >= 3 {
				fenceChar = trimmed[0]
				fenceLen = n
				outLines = append(outLines, "")
				continue
			}
		}
		outLines = append(outLines, stripInlineCode(line))
	}
	return strings.Join(outLines, "\n")
}

func countLeadingByte(s string, b byte) int {
	n := 0
	for n < len(s) && s[n] == b {
		n++
	}
	return n
}

func stripInlineCode(line string) string {
	var b strings.Builder
	b.Grow(len(line))
	for i := 0; i < len(line); {
		if line[i] != '`' {
			b.WriteByte(line[i])
			i++
			continue
		}
		ticks := 0
		for i+ticks < len(line) && line[i+ticks] == '`' {
			ticks++
		}
		closeMarker := strings.Repeat("`", ticks)
		end := strings.Index(line[i+ticks:], closeMarker)
		if end == -1 {
			b.WriteString(line[i : i+ticks])
			i += ticks
			continue
		}
		// Replace inline code span with spaces to preserve separation.
		b.WriteByte(' ')
		i = i + ticks + end + ticks
	}
	return b.String()
}

func extractMarkdownLinks(src string) []string {
	var targets []string
	for i := 0; i < len(src); i++ {
		if src[i] != ']' || i+1 >= len(src) || src[i+1] != '(' {
			continue
		}
		if !hasMatchingOpenBracket(src, i) {
			continue
		}
		start := i + 2
		depth := 1
		j := start
		for j < len(src) && depth > 0 {
			ch := src[j]
			if ch == '\n' {
				break
			}
			if ch == '\\' && j+1 < len(src) {
				j += 2
				continue
			}
			if ch == '(' {
				depth++
			} else if ch == ')' {
				depth--
				if depth == 0 {
					break
				}
			}
			j++
		}
		if depth == 0 {
			targets = append(targets, src[start:j])
			i = j
		}
	}
	return targets
}

func isEscaped(src string, idx int) bool {
	bs := 0
	for k := idx - 1; k >= 0 && src[k] == '\\'; k-- {
		bs++
	}
	return bs%2 == 1
}

func hasMatchingOpenBracket(src string, closeIdx int) bool {
	if isEscaped(src, closeIdx) {
		return false
	}
	depth := 1
	for k := closeIdx - 1; k >= 0 && src[k] != '\n'; k-- {
		if isEscaped(src, k) {
			continue
		}
		switch src[k] {
		case ']':
			depth++
		case '[':
			depth--
			if depth == 0 {
				return true
			}
		}
	}
	return false
}

func cleanLinkTarget(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	// Angle-bracketed destination: <path with spaces>
	if strings.HasPrefix(s, "<") {
		if end := strings.IndexByte(s, '>'); end != -1 {
			s = s[1:end]
		}
	} else {
		// Drop optional link title separated by whitespace.
		if idx := strings.IndexAny(s, " \t"); idx != -1 {
			s = s[:idx]
		}
	}
	// Drop query string and fragment identifier.
	if idx := strings.IndexByte(s, '#'); idx != -1 {
		s = s[:idx]
	}
	if idx := strings.IndexByte(s, '?'); idx != -1 {
		s = s[:idx]
	}
	s = strings.TrimSpace(s)
	if s == "" {
		return ""
	}
	lower := strings.ToLower(s)
	if strings.HasPrefix(lower, "http://") ||
		strings.HasPrefix(lower, "https://") ||
		strings.HasPrefix(lower, "mailto:") ||
		strings.HasPrefix(lower, "data:") ||
		strings.HasPrefix(lower, "tel:") {
		return ""
	}
	return s
}
