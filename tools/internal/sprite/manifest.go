package sprite

import (
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Manifest defines palette paths, exclusions, asset rules, exact-path exemptions,
// and Markdown gallery checks for the repository.
type Manifest struct {
	PalettesDir       string         `json:"palettes_dir"`
	ExcludedPaths     []ExcludedPath `json:"excluded_paths"`
	Rules             []AssetRule    `json:"rules"`
	Exemptions        []Exemption    `json:"exemptions"`
	MarkdownGalleries []GalleryRule  `json:"markdown_galleries"`
}

// ExcludedPath excludes non-pixel or archival paths with an explicit reason.
type ExcludedPath struct {
	Pattern string `json:"pattern"`
	Reason  string `json:"reason"`
}

// AssetRule defines validation constraints for matched PNG and GIF assets.
type AssetRule struct {
	Pattern           string   `json:"pattern"`
	Role              string   `json:"role"` // native | scaled | sheet | animated_gif
	Width             int      `json:"width,omitempty"`
	Height            int      `json:"height,omitempty"`
	Scale             int      `json:"scale,omitempty"`
	Transparent       *bool    `json:"transparent,omitempty"`
	RequireLoop       bool     `json:"require_loop,omitempty"`
	RequireScaledPair bool     `json:"require_scaled_pair,omitempty"`
	PairNativeSuffix  string   `json:"pair_native_suffix,omitempty"`
	Palettes          []string `json:"palettes,omitempty"`
}

// Exemption skips named checks for one exact relative file path (wildcards forbidden).
type Exemption struct {
	Path       string   `json:"path"`
	SkipChecks []string `json:"skip_checks"`
	Reason     string   `json:"reason"`
}

// GalleryRule verifies directory-to-Markdown link coverage and count phrases.
type GalleryRule struct {
	Label                 string   `json:"label"`
	Markdown              string   `json:"markdown"`
	Dir                   string   `json:"dir"`
	CountExcludeDirs      []string `json:"count_exclude_dirs,omitempty"`
	LinkExcludeDirs       []string `json:"link_exclude_dirs,omitempty"`
	RequireAllSubdirsLink bool     `json:"require_all_subdirs_linked,omitempty"`
	CountPatterns         []string `json:"count_patterns,omitempty"`
}

// CheckReport summarizes a full repository verification run.
type CheckReport struct {
	PNGs          int
	GIFs          int
	Pairs         int
	Excluded      int
	MarkdownFiles int
	Duration      time.Duration
	Errors        []error
}

// MatchGlob matches a slash-separated relative path against a glob pattern
// supporting '*' (single segment), '?' (single non-slash rune), and '**'
// (zero or more segments).
func MatchGlob(pattern, relPath string) bool {
	pattern = strings.TrimPrefix(path.Clean(filepath.ToSlash(pattern)), "./")
	relPath = strings.TrimPrefix(path.Clean(filepath.ToSlash(relPath)), "./")
	if pattern == "." && relPath == "." {
		return true
	}
	patSegs := strings.Split(pattern, "/")
	pathSegs := strings.Split(relPath, "/")
	return matchSegments(patSegs, pathSegs)
}

func matchSegments(pat, str []string) bool {
	type key struct{ i, j int }
	memo := make(map[key]bool)
	var dp func(i, j int) bool
	dp = func(i, j int) bool {
		if i == len(pat) {
			return j == len(str)
		}
		k := key{i, j}
		if res, ok := memo[k]; ok {
			return res
		}
		var res bool
		if pat[i] == "**" {
			// Match zero segments or consume one segment and keep matching '**'.
			res = dp(i+1, j) || (j < len(str) && dp(i, j+1))
		} else if j < len(str) && matchSegment(pat[i], str[j]) {
			res = dp(i+1, j+1)
		}
		memo[k] = res
		return res
	}
	return dp(0, 0)
}

func matchSegment(pat, s string) bool {
	pr := []rune(pat)
	sr := []rune(s)
	pi, si := 0, 0
	starIdx := -1
	matchIdx := 0
	for si < len(sr) {
		if pi < len(pr) && (pr[pi] == '?' || pr[pi] == sr[si]) {
			pi++
			si++
		} else if pi < len(pr) && pr[pi] == '*' {
			starIdx = pi
			matchIdx = si
			pi++
		} else if starIdx != -1 {
			pi = starIdx + 1
			matchIdx++
			si = matchIdx
		} else {
			return false
		}
	}
	for pi < len(pr) && pr[pi] == '*' {
		pi++
	}
	return pi == len(pr)
}

var validSkipChecks = map[string]bool{
	"palette":     true,
	"size":        true,
	"pair":        true,
	"scale":       true,
	"loop":        true,
	"transparent": true,
}

// LoadManifest reads, validates, and resolves palettes referenced by manifestPath.
func LoadManifest(root, manifestPath string) (*Manifest, map[string]PaletteManifest, error) {
	fullPath := manifestPath
	if !filepath.IsAbs(fullPath) {
		fullPath = filepath.Join(root, manifestPath)
	}
	data, err := os.ReadFile(fullPath)
	if err != nil {
		return nil, nil, fmt.Errorf("read manifest %q: %w", manifestPath, err)
	}
	var m Manifest
	if err := json.Unmarshal(data, &m); err != nil {
		return nil, nil, fmt.Errorf("parse manifest %q: %w", manifestPath, err)
	}
	if strings.TrimSpace(m.PalettesDir) == "" {
		return nil, nil, errors.New("manifest palettes_dir must not be empty")
	}

	for i, ex := range m.ExcludedPaths {
		if strings.TrimSpace(ex.Pattern) == "" {
			return nil, nil, fmt.Errorf("excluded_paths[%d] pattern must not be empty", i)
		}
		if strings.TrimSpace(ex.Reason) == "" {
			return nil, nil, fmt.Errorf("excluded_paths[%d] (%q) reason must not be empty", i, ex.Pattern)
		}
	}

	seenExemptPaths := make(map[string]bool, len(m.Exemptions))
	for i, ex := range m.Exemptions {
		p := strings.TrimSpace(ex.Path)
		if p == "" {
			return nil, nil, fmt.Errorf("exemptions[%d] path must not be empty", i)
		}
		if strings.ContainsAny(p, "*?[") {
			return nil, nil, fmt.Errorf("exemptions[%d] path %q must be an exact path with no wildcards", i, ex.Path)
		}
		norm := strings.TrimPrefix(path.Clean(filepath.ToSlash(p)), "./")
		if seenExemptPaths[norm] {
			return nil, nil, fmt.Errorf("exemptions[%d] duplicate path %q", i, norm)
		}
		seenExemptPaths[norm] = true
		if len(ex.SkipChecks) == 0 {
			return nil, nil, fmt.Errorf("exemptions[%d] (%q) skip_checks must not be empty", i, ex.Path)
		}
		seenChecks := make(map[string]bool, len(ex.SkipChecks))
		for j, sc := range ex.SkipChecks {
			name := strings.ToLower(strings.TrimSpace(sc))
			if !validSkipChecks[name] {
				return nil, nil, fmt.Errorf("exemptions[%d] (%q) skip_checks[%d] has unknown check %q", i, ex.Path, j, sc)
			}
			if seenChecks[name] {
				return nil, nil, fmt.Errorf("exemptions[%d] (%q) skip_checks[%d] duplicates check %q", i, ex.Path, j, name)
			}
			seenChecks[name] = true
		}
		if strings.TrimSpace(ex.Reason) == "" {
			return nil, nil, fmt.Errorf("exemptions[%d] (%q) reason must not be empty", i, ex.Path)
		}
	}

	palDir := m.PalettesDir
	if !filepath.IsAbs(palDir) {
		palDir = filepath.Join(root, palDir)
	}
	entries, err := os.ReadDir(palDir)
	if err != nil {
		return nil, nil, fmt.Errorf("read palettes_dir %q: %w", m.PalettesDir, err)
	}
	palettes := make(map[string]PaletteManifest)
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		pm, err := LoadPaletteManifest(filepath.Join(palDir, entry.Name()))
		if err != nil {
			return nil, nil, err
		}
		if _, dup := palettes[pm.Name()]; dup {
			return nil, nil, fmt.Errorf("duplicate palette name %q", pm.Name())
		}
		palettes[pm.Name()] = pm
	}

	for i, rule := range m.Rules {
		if strings.TrimSpace(rule.Pattern) == "" {
			return nil, nil, fmt.Errorf("rules[%d] pattern must not be empty", i)
		}
		switch rule.Role {
		case "native", "scaled", "sheet", "animated_gif":
		default:
			return nil, nil, fmt.Errorf("rules[%d] (%q) has unknown role %q", i, rule.Pattern, rule.Role)
		}
		for _, pn := range rule.Palettes {
			if _, ok := palettes[pn]; !ok {
				return nil, nil, fmt.Errorf("rules[%d] (%q) references unknown palette %q", i, rule.Pattern, pn)
			}
		}
	}

	return &m, palettes, nil
}

// CheckRepo validates every PNG, GIF, native/scaled pair, and Markdown doc/gallery
// under root according to manifestPath.
func CheckRepo(root, manifestPath string) (CheckReport, error) {
	start := time.Now()
	manifest, palettes, err := LoadManifest(root, manifestPath)
	if err != nil {
		return CheckReport{Duration: time.Since(start)}, err
	}

	exemptMap := make(map[string]map[string]bool, len(manifest.Exemptions))
	for _, ex := range manifest.Exemptions {
		norm := strings.TrimPrefix(path.Clean(filepath.ToSlash(strings.TrimSpace(ex.Path))), "./")
		skips := make(map[string]bool, len(ex.SkipChecks))
		for _, sc := range ex.SkipChecks {
			skips[strings.ToLower(strings.TrimSpace(sc))] = true
		}
		exemptMap[norm] = skips
	}

	type assetJob struct {
		relPath string
		absPath string
		rule    AssetRule
	}

	var jobs []assetJob
	var report CheckReport
	var earlyErrs []string

	err = filepath.WalkDir(root, func(p string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			if d.Name() == ".git" {
				return filepath.SkipDir
			}
			return nil
		}
		ext := strings.ToLower(filepath.Ext(d.Name()))
		if ext != ".png" && ext != ".gif" {
			return nil
		}
		rel, err := filepath.Rel(root, p)
		if err != nil {
			return err
		}
		relSlash := filepath.ToSlash(rel)

		for _, ex := range manifest.ExcludedPaths {
			if MatchGlob(ex.Pattern, relSlash) {
				report.Excluded++
				return nil
			}
		}

		matched := false
		for _, rule := range manifest.Rules {
			if MatchGlob(rule.Pattern, relSlash) {
				jobs = append(jobs, assetJob{relPath: relSlash, absPath: p, rule: rule})
				matched = true
				break
			}
		}
		if !matched {
			earlyErrs = append(earlyErrs, fmt.Sprintf("%s: unclassified asset (no matching manifest rule)", relSlash))
		}
		return nil
	})
	if err != nil {
		return CheckReport{Duration: time.Since(start)}, err
	}

	mergedPalettes := make(map[string]*PaletteManifest)
	resolveRulePalette := func(rule AssetRule) (*PaletteManifest, error) {
		if len(rule.Palettes) == 0 {
			return nil, nil
		}
		key := strings.Join(rule.Palettes, "+")
		if pm, ok := mergedPalettes[key]; ok {
			return pm, nil
		}
		if len(rule.Palettes) == 1 {
			pm := palettes[rule.Palettes[0]]
			cp := pm.clonePtr()
			mergedPalettes[key] = cp
			return cp, nil
		}
		list := make([]PaletteManifest, len(rule.Palettes))
		for i, name := range rule.Palettes {
			list[i] = palettes[name]
		}
		merged, err := MergePalettes(key, list...)
		if err != nil {
			return nil, err
		}
		cp := merged.clonePtr()
		mergedPalettes[key] = cp
		return cp, nil
	}

	var mu sync.Mutex
	var errStrings []string
	errStrings = append(errStrings, earlyErrs...)
	addErr := func(rel string, e error) {
		mu.Lock()
		errStrings = append(errStrings, fmt.Sprintf("%s: %s", rel, e.Error()))
		mu.Unlock()
	}

	var pngCount, gifCount, pairCount atomic.Int64
	workers := runtime.GOMAXPROCS(0)
	if workers < 1 {
		workers = 1
	}
	if workers > 8 {
		workers = 8
	}

	// Pre-resolve palettes before fanning out workers to avoid map races.
	jobPalettes := make([]*PaletteManifest, len(jobs))
	for i, j := range jobs {
		pm, err := resolveRulePalette(j.rule)
		if err != nil {
			addErr(j.relPath, err)
			continue
		}
		jobPalettes[i] = pm
	}
	indexedCh := make(chan int, len(jobs))
	for i := range jobs {
		indexedCh <- i
	}
	close(indexedCh)

	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for idx := range indexedCh {
				j := jobs[idx]
				skips := exemptMap[j.relPath]
				pal := jobPalettes[idx]
				if skips["palette"] {
					pal = nil
				}

				switch j.rule.Role {
				case "native":
					pngCount.Add(1)
					f, err := os.Open(j.absPath)
					if err != nil {
						addErr(j.relPath, err)
						continue
					}
					img, err := png.Decode(f)
					_ = f.Close()
					if err != nil {
						addErr(j.relPath, fmt.Errorf("decode PNG: %w", err))
						continue
					}
					ns, err := NewNativeSprite(img, pal)
					if err != nil {
						addErr(j.relPath, err)
						continue
					}
					if !skips["size"] {
						if j.rule.Width > 0 && ns.Width() != j.rule.Width {
							addErr(j.relPath, fmt.Errorf("expected width %d, got %d", j.rule.Width, ns.Width()))
						}
						if j.rule.Height > 0 && ns.Height() != j.rule.Height {
							addErr(j.relPath, fmt.Errorf("expected height %d, got %d", j.rule.Height, ns.Height()))
						}
					}
					if j.rule.RequireScaledPair && !skips["pair"] && j.rule.PairNativeSuffix != "" {
						scaledPath := deriveScaledPath(j.absPath, j.rule.PairNativeSuffix)
						if scaledPath == "" {
							addErr(j.relPath, fmt.Errorf("cannot derive scaled pair path using suffix %q", j.rule.PairNativeSuffix))
							continue
						}
						sf, err := os.Open(scaledPath)
						if err != nil {
							addErr(j.relPath, fmt.Errorf("missing scaled pair %q: %w", filepath.Base(scaledPath), err))
							continue
						}
						simg, err := png.Decode(sf)
						_ = sf.Close()
						if err != nil {
							addErr(j.relPath, fmt.Errorf("decode scaled pair %q: %w", filepath.Base(scaledPath), err))
							continue
						}
						sw := simg.Bounds().Dx()
						if sw%ns.Width() != 0 {
							addErr(j.relPath, fmt.Errorf("scaled pair %q width %d is not a multiple of native width %d", filepath.Base(scaledPath), sw, ns.Width()))
							continue
						}
						scale := sw / ns.Width()
						se, err := NewScaledExport(simg, scale, nil)
						if err != nil {
							addErr(j.relPath, fmt.Errorf("scaled pair %q: %w", filepath.Base(scaledPath), err))
							continue
						}
						if err := VerifyScaledPair(ns, se); err != nil {
							addErr(j.relPath, err)
							continue
						}
						pairCount.Add(1)
					}

				case "scaled":
					pngCount.Add(1)
					f, err := os.Open(j.absPath)
					if err != nil {
						addErr(j.relPath, err)
						continue
					}
					img, err := png.Decode(f)
					_ = f.Close()
					if err != nil {
						addErr(j.relPath, fmt.Errorf("decode PNG: %w", err))
						continue
					}
					if !skips["size"] {
						b := img.Bounds()
						if j.rule.Width > 0 && b.Dx() != j.rule.Width {
							addErr(j.relPath, fmt.Errorf("expected width %d, got %d", j.rule.Width, b.Dx()))
						}
						if j.rule.Height > 0 && b.Dy() != j.rule.Height {
							addErr(j.relPath, fmt.Errorf("expected height %d, got %d", j.rule.Height, b.Dy()))
						}
					}
					if !skips["scale"] && j.rule.Scale >= 2 {
						if _, err := NewScaledExport(img, j.rule.Scale, pal); err != nil {
							addErr(j.relPath, err)
						}
					} else {
						if err := ValidateSheetPNG(img, 0, 0, pal); err != nil {
							addErr(j.relPath, err)
						}
					}
					if j.rule.PairNativeSuffix != "" && !skips["pair"] {
						nativePath := deriveNativePath(j.absPath, j.rule.PairNativeSuffix)
						if _, err := os.Stat(nativePath); err != nil {
							addErr(j.relPath, fmt.Errorf("missing native pair %q: %w", filepath.Base(nativePath), err))
						}
					}

				case "sheet":
					pngCount.Add(1)
					f, err := os.Open(j.absPath)
					if err != nil {
						addErr(j.relPath, err)
						continue
					}
					img, err := png.Decode(f)
					_ = f.Close()
					if err != nil {
						addErr(j.relPath, fmt.Errorf("decode PNG: %w", err))
						continue
					}
					ew, eh := j.rule.Width, j.rule.Height
					if skips["size"] {
						ew, eh = 0, 0
					}
					if err := ValidateSheetPNG(img, ew, eh, pal); err != nil {
						addErr(j.relPath, err)
					}

				case "animated_gif":
					gifCount.Add(1)
					f, err := os.Open(j.absPath)
					if err != nil {
						addErr(j.relPath, err)
						continue
					}
					opts := GIFCheckOptions{
						ExpectedWidth:  j.rule.Width,
						ExpectedHeight: j.rule.Height,
						ExpectedScale:  j.rule.Scale,
						RequireLoop:    j.rule.RequireLoop && !skips["loop"],
						Palette:        pal,
					}
					if j.rule.Transparent != nil && !skips["transparent"] {
						if *j.rule.Transparent {
							opts.Transparency = TransparencyRequired
						} else {
							opts.Transparency = TransparencyOpaque
						}
					}
					if skips["size"] {
						opts.ExpectedWidth = 0
						opts.ExpectedHeight = 0
					}
					if skips["scale"] {
						opts.ExpectedScale = 0
					}
					_, err = VerifyAnimatedGIF(f, opts)
					_ = f.Close()
					if err != nil {
						addErr(j.relPath, err)
					}
				}
			}
		}()
	}
	wg.Wait()

	mdCount, mdErrs := CheckMarkdownDocs(root, manifest.MarkdownGalleries)
	for _, e := range mdErrs {
		errStrings = append(errStrings, e.Error())
	}

	sort.Strings(errStrings)
	errs := make([]error, len(errStrings))
	for i, s := range errStrings {
		errs[i] = errors.New(s)
	}

	report.PNGs = int(pngCount.Load())
	report.GIFs = int(gifCount.Load())
	report.Pairs = int(pairCount.Load())
	report.MarkdownFiles = mdCount
	report.Duration = time.Since(start)
	report.Errors = errs
	return report, nil
}

func deriveScaledPath(nativeAbs, suffix string) string {
	dir := filepath.Dir(nativeAbs)
	base := filepath.Base(nativeAbs)
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)
	if !strings.HasSuffix(stem, suffix) {
		return ""
	}
	return filepath.Join(dir, strings.TrimSuffix(stem, suffix)+ext)
}

func deriveNativePath(scaledAbs, suffix string) string {
	dir := filepath.Dir(scaledAbs)
	base := filepath.Base(scaledAbs)
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)
	return filepath.Join(dir, stem+suffix+ext)
}
