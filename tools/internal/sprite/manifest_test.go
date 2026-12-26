package sprite

import (
	"image"
	"image/color"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseLetterGrid(t *testing.T) {
	input := `
# comment line
a=#7e3a5c
b=#f2cfcb

.ab
b.a
`
	ns, err := ParseLetterGrid(strings.NewReader(input))
	if err != nil {
		t.Fatalf("ParseLetterGrid error: %v", err)
	}
	if ns.Width() != 3 || ns.Height() != 2 {
		t.Fatalf("dims = %dx%d, want 3x2", ns.Width(), ns.Height())
	}
	if ns.At(0, 0).A != 0 {
		t.Fatalf("expected transparent at [0,0], got %+v", ns.At(0, 0))
	}
	if FormatHexColor(ns.At(1, 0)) != "#7e3a5c" {
		t.Fatalf("expected #7e3a5c at [1,0], got %s", FormatHexColor(ns.At(1, 0)))
	}

	if _, err := ParseLetterGrid(strings.NewReader("a=#7e3a5c\nax\n")); err == nil {
		t.Fatal("expected unknown key error")
	}
	if _, err := ParseLetterGrid(strings.NewReader("a=#7e3a5c\naaa\naa\n")); err == nil {
		t.Fatal("expected ragged row error")
	}
}

func TestMatchGlob(t *testing.T) {
	cases := []struct {
		pattern string
		path    string
		want    bool
	}{
		{"studio/quad/**/*-sheet.png", "studio/quad/quad-turnaround-sheet.png", true},
		{"studio/quad/**/*-sheet.png", "studio/quad/expressions/lulu-expression-sheet.png", true},
		{"studio/quad/**/*-sheet.png", "studio/quad/a/b/c-sheet.png", true},
		{"studio/quad/*-sheet.png", "studio/quad/expressions/lulu-expression-sheet.png", false},
		{"flags/**/frame-?.png", "flags/trans/frames/frame-0.png", true},
		{"flags/**/frame-?.png", "flags/trans/frames/frame-10.png", false},
		{"studio/costumes/nico-rosberg/*.png", "studio/costumes/nico-rosberg/fireball/sheet.png", false},
		{"references/**", "references/32px/front.txt", true},
	}
	for _, tc := range cases {
		if got := MatchGlob(tc.pattern, tc.path); got != tc.want {
			t.Errorf("MatchGlob(%q, %q) = %v, want %v", tc.pattern, tc.path, got, tc.want)
		}
	}
}

func TestLoadManifestRejectsInvalidExemptions(t *testing.T) {
	dir := t.TempDir()
	palDir := filepath.Join(dir, "palettes")
	if err := os.MkdirAll(palDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(palDir, "p.json"), []byte(`{"name":"p","max_colors":1,"colors":[{"name":"a","hex":"#000000"}]}`), 0o644); err != nil {
		t.Fatal(err)
	}

	emptyReason := `{"palettes_dir":"palettes","exemptions":[{"path":"a.png","skip_checks":["palette"],"reason":"   "}]}`
	m1 := filepath.Join(dir, "m1.json")
	_ = os.WriteFile(m1, []byte(emptyReason), 0o644)
	if _, _, err := LoadManifest(dir, m1); err == nil {
		t.Fatal("expected empty exemption reason to fail")
	}

	wildcard := `{"palettes_dir":"palettes","exemptions":[{"path":"flags/*.png","skip_checks":["palette"],"reason":"bad"}]}`
	m2 := filepath.Join(dir, "m2.json")
	_ = os.WriteFile(m2, []byte(wildcard), 0o644)
	if _, _, err := LoadManifest(dir, m2); err == nil {
		t.Fatal("expected wildcard exemption path to fail")
	}

	emptySkips := `{"palettes_dir":"palettes","exemptions":[{"path":"a.png","skip_checks":[],"reason":"empty"}]}`
	m3 := filepath.Join(dir, "m3.json")
	_ = os.WriteFile(m3, []byte(emptySkips), 0o644)
	if _, _, err := LoadManifest(dir, m3); err == nil {
		t.Fatal("expected empty skip_checks to fail")
	}

	unknownSkip := `{"palettes_dir":"palettes","exemptions":[{"path":"a.png","skip_checks":["pallete"],"reason":"typo"}]}`
	m4 := filepath.Join(dir, "m4.json")
	_ = os.WriteFile(m4, []byte(unknownSkip), 0o644)
	if _, _, err := LoadManifest(dir, m4); err == nil || !strings.Contains(err.Error(), "unknown check") {
		t.Fatalf("expected unknown skip_checks typo to fail, got: %v", err)
	}

	dupSkip := `{"palettes_dir":"palettes","exemptions":[{"path":"a.png","skip_checks":["palette","PALETTE"],"reason":"dup"}]}`
	m5 := filepath.Join(dir, "m5.json")
	_ = os.WriteFile(m5, []byte(dupSkip), 0o644)
	if _, _, err := LoadManifest(dir, m5); err == nil || !strings.Contains(err.Error(), "duplicates check") {
		t.Fatalf("expected duplicate skip_checks to fail, got: %v", err)
	}

	dupPath := `{"palettes_dir":"palettes","exemptions":[{"path":"a.png","skip_checks":["palette"],"reason":"first"},{"path":"./a.png","skip_checks":["size"],"reason":"second"}]}`
	m6 := filepath.Join(dir, "m6.json")
	_ = os.WriteFile(m6, []byte(dupPath), 0o644)
	if _, _, err := LoadManifest(dir, m6); err == nil || !strings.Contains(err.Error(), "duplicate path") {
		t.Fatalf("expected duplicate exemption path to fail, got: %v", err)
	}
}

func TestCheckRepoRejectsOrphanedScaledPNG(t *testing.T) {
	dir := t.TempDir()
	palDir := filepath.Join(dir, "palettes")
	if err := os.MkdirAll(palDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(palDir, "p.json"), []byte(`{"name":"p","max_colors":1,"colors":[{"name":"a","hex":"#000000"}]}`), 0o644); err != nil {
		t.Fatal(err)
	}

	// Write a 2x2 scaled PNG with no matching foo-1x1.png native sibling.
	img := image.NewNRGBA(image.Rect(0, 0, 2, 2))
	for y := 0; y < 2; y++ {
		for x := 0; x < 2; x++ {
			img.SetNRGBA(x, y, color.NRGBA{R: 0, G: 0, B: 0, A: 255})
		}
	}
	f, err := os.Create(filepath.Join(dir, "foo.png"))
	if err != nil {
		t.Fatal(err)
	}
	if err := EncodePNG(f, img); err != nil {
		_ = f.Close()
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}

	manifestJSON := `{
		"palettes_dir": "palettes",
		"rules": [
			{"pattern": "*-1x1.png", "role": "native", "width": 1, "height": 1, "require_scaled_pair": true, "pair_native_suffix": "-1x1"},
			{"pattern": "*.png", "role": "scaled", "width": 2, "height": 2, "scale": 2, "pair_native_suffix": "-1x1"}
		]
	}`
	mPath := filepath.Join(dir, "manifest.json")
	if err := os.WriteFile(mPath, []byte(manifestJSON), 0o644); err != nil {
		t.Fatal(err)
	}

	report, err := CheckRepo(dir, mPath)
	if err != nil {
		t.Fatalf("CheckRepo error: %v", err)
	}
	if len(report.Errors) != 1 || !strings.Contains(report.Errors[0].Error(), "foo-1x1.png") {
		t.Fatalf("expected missing native pair error naming foo-1x1.png, got: %v", report.Errors)
	}
}

func TestCheckMarkdownDocs(t *testing.T) {
	dir := t.TempDir()
	_ = os.MkdirAll(filepath.Join(dir, "items", "alpha"), 0o755)
	_ = os.MkdirAll(filepath.Join(dir, "items", "beta"), 0o755)
	_ = os.WriteFile(filepath.Join(dir, "items", "alpha", "a.txt"), []byte("ok"), 0o644)

	doc := "# Gallery\n\nAll one items:\n- [alpha](items/alpha/a.txt)\n\n" +
		"```md\n[ignored](does/not/exist.md)\n```\n" +
		"Inline `[also-ignored](nope.md)` is fine.\n" +
		"Stray ](not-a-link.png) without open bracket is fine.\n" +
		"Escaped \\[nope](escaped.png) is fine.\n" +
		"Broken: [bad](missing.md) and ![alt](missing.png)\n"
	_ = os.WriteFile(filepath.Join(dir, "README.md"), []byte(doc), 0o644)

	count, errs := CheckMarkdownDocs(dir, []GalleryRule{
		{
			Label:                 "items",
			Markdown:              "README.md",
			Dir:                   "items",
			RequireAllSubdirsLink: true,
			CountPatterns:         []string{`(?i)\ball\s+([a-z]+|\d+)\s+items\b`},
		},
	})
	if count != 1 {
		t.Fatalf("markdown count = %d, want 1", count)
	}
	joined := make([]string, len(errs))
	for i, e := range errs {
		joined[i] = e.Error()
	}
	all := strings.Join(joined, "\n")

	if strings.Contains(all, "does/not/exist.md") || strings.Contains(all, "nope.md") ||
		strings.Contains(all, "not-a-link.png") || strings.Contains(all, "escaped.png") {
		t.Fatalf("code-block, inline-code, stray ](, or escaped links should be ignored, got:\n%s", all)
	}
	if !strings.Contains(all, "missing.md") {
		t.Fatalf("expected broken link missing.md error, got:\n%s", all)
	}
	if !strings.Contains(all, "missing.png") {
		t.Fatalf("expected broken image link missing.png error, got:\n%s", all)
	}
	if !strings.Contains(all, "items/beta") {
		t.Fatalf("expected missing subdir items/beta error, got:\n%s", all)
	}
	if !strings.Contains(all, "documented 1, actual 2") {
		t.Fatalf("expected count mismatch error, got:\n%s", all)
	}
}
