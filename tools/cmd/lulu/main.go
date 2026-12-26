package main

import (
	"errors"
	"flag"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/CtrlSpice/lulu/tools/internal/sprite"
)

func main() {
	if len(os.Args) < 2 {
		printUsage()
		os.Exit(2)
	}

	var err error
	switch os.Args[1] {
	case "check":
		err = cmdCheck(os.Args[2:])
	case "snap":
		err = cmdSnap(os.Args[2:])
	case "check-freeze":
		err = cmdCheckFreeze(os.Args[2:])
	case "export":
		err = cmdExport(os.Args[2:])
	case "render-grid":
		err = cmdRenderGrid(os.Args[2:])
	case "-h", "--help", "help":
		printUsage()
		return
	default:
		printUsage()
		err = fmt.Errorf("unknown subcommand %q", os.Args[1])
	}

	if err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return
		}
		fmt.Fprintf(os.Stderr, "lulu: %s\n", err)
		os.Exit(1)
	}
}

func printUsage() {
	fmt.Fprintln(os.Stderr, "Usage: lulu <command> [flags]")
	fmt.Fprintln(os.Stderr, "")
	fmt.Fprintln(os.Stderr, "Commands:")
	fmt.Fprintln(os.Stderr, "  check         Validate PNGs, GIFs, pairs, palettes, and Markdown docs")
	fmt.Fprintln(os.Stderr, "  snap          Slice, matte-strip, grid-snap, and palette-lock a contact sheet")
	fmt.Fprintln(os.Stderr, "  check-freeze  Verify pixels outside an edit rectangle are byte-identical")
	fmt.Fprintln(os.Stderr, "  export        Export scaled PNGs, transparent/opaque GIFs, and preview sheets")
	fmt.Fprintln(os.Stderr, "  render-grid   Render one or more letter-grid sprites to PNG or GIF")
}

func cmdCheck(args []string) error {
	fs := flag.NewFlagSet("check", flag.ContinueOnError)
	root := fs.String("root", ".", "repository root directory")
	manifest := fs.String("manifest", "tools/manifest.json", "path to manifest JSON")
	if err := fs.Parse(args); err != nil {
		return err
	}

	report, err := sprite.CheckRepo(*root, *manifest)
	if err != nil {
		return err
	}
	fmt.Printf("Checked %d PNGs, %d GIFs, %d pairs, %d excluded, %d Markdown files in %s\n",
		report.PNGs, report.GIFs, report.Pairs, report.Excluded, report.MarkdownFiles, report.Duration.Round(1e6))
	if len(report.Errors) > 0 {
		for _, e := range report.Errors {
			fmt.Fprintf(os.Stderr, "  FAIL %s\n", e)
		}
		return fmt.Errorf("%d check failure(s)", len(report.Errors))
	}
	fmt.Println("OK: all checks passed")
	return nil
}

func cmdSnap(args []string) error {
	fs := flag.NewFlagSet("snap", flag.ContinueOnError)
	inPath := fs.String("in", "", "input contact sheet PNG path")
	outDir := fs.String("out-dir", "", "output directory for snapped native sprites")
	prefix := fs.String("prefix", "frame", "output filename prefix")
	cols := fs.Int("cols", 1, "contact sheet columns")
	rows := fs.Int("rows", 1, "contact sheet rows")
	width := fs.Int("width", 64, "target native sprite width")
	height := fs.Int("height", 64, "target native sprite height")
	palettePath := fs.String("palette", "", "optional palette JSON path")
	matteStr := fs.String("matte", "", "comma-separated matte hex colours (or 'auto')")
	matteThreshold := fs.Float64("matte-threshold", sprite.DefaultMatteThreshold, "OKLab matte distance threshold")
	globalMatte := fs.Bool("global-matte", false, "key matte colour anywhere in the cell instead of border flood-fill")
	freezeBasePath := fs.String("freeze-base", "", "optional native PNG whose pixels outside -edit-rect stay byte-identical")
	editRectStr := fs.String("edit-rect", "", "editable rectangle x,y,w,h (used with -freeze-base)")
	if err := fs.Parse(args); err != nil {
		return err
	}

	if *inPath == "" || *outDir == "" {
		return errors.New("snap requires -in and -out-dir")
	}

	img, err := loadPNG(*inPath)
	if err != nil {
		return err
	}

	opts := sprite.SnapOptions{
		Cols:           *cols,
		Rows:           *rows,
		TargetWidth:    *width,
		TargetHeight:   *height,
		GlobalMatte:    *globalMatte,
		MatteThreshold: *matteThreshold,
	}

	if *matteStr == "auto" {
		opts.AutoMatte = true
	} else if *matteStr != "" {
		for _, tok := range strings.Split(*matteStr, ",") {
			c, err := sprite.ParseHexColor(strings.TrimSpace(tok))
			if err != nil {
				return fmt.Errorf("-matte: %w", err)
			}
			opts.MatteColors = append(opts.MatteColors, c)
		}
	}

	if *palettePath != "" {
		pm, err := sprite.LoadPaletteManifest(*palettePath)
		if err != nil {
			return err
		}
		opts.Palette = &pm
	}

	if (*freezeBasePath != "") != (*editRectStr != "") {
		return errors.New("snap requires -freeze-base and -edit-rect together")
	}

	if *freezeBasePath != "" {
		rect, err := parseEditRect(*editRectStr)
		if err != nil {
			return fmt.Errorf("-edit-rect: %w", err)
		}
		bimg, err := loadPNG(*freezeBasePath)
		if err != nil {
			return err
		}
		base, err := sprite.NewNativeSprite(bimg, nil)
		if err != nil {
			return fmt.Errorf("-freeze-base: %w", err)
		}
		opts.FreezeBase = &base
		opts.EditRect = rect
	}

	frames, err := sprite.SnapContactSheet(img, opts)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		return err
	}
	for i, frame := range frames {
		name := fmt.Sprintf("%s-%d-%dx%d.png", *prefix, i, *width, *height)
		if len(frames) == 1 {
			name = fmt.Sprintf("%s-%dx%d.png", *prefix, *width, *height)
		}
		outPath := filepath.Join(*outDir, name)
		if err := savePNG(outPath, frame.Image()); err != nil {
			return err
		}
		fmt.Println(outPath)
	}
	return nil
}

func cmdCheckFreeze(args []string) error {
	fs := flag.NewFlagSet("check-freeze", flag.ContinueOnError)
	basePath := fs.String("base", "", "base native sprite PNG path")
	editedPath := fs.String("edited", "", "edited native sprite PNG path")
	editRectStr := fs.String("edit-rect", "", "editable rectangle x,y,w,h")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *basePath == "" || *editedPath == "" || *editRectStr == "" {
		return errors.New("check-freeze requires -base, -edited, and -edit-rect")
	}
	rect, err := parseEditRect(*editRectStr)
	if err != nil {
		return fmt.Errorf("-edit-rect: %w", err)
	}
	baseImg, err := loadPNG(*basePath)
	if err != nil {
		return err
	}
	editedImg, err := loadPNG(*editedPath)
	if err != nil {
		return err
	}
	base, err := sprite.NewNativeSprite(baseImg, nil)
	if err != nil {
		return fmt.Errorf("-base: %w", err)
	}
	edited, err := sprite.NewNativeSprite(editedImg, nil)
	if err != nil {
		return fmt.Errorf("-edited: %w", err)
	}
	if err := sprite.VerifyFrozenRegion(base, edited, rect); err != nil {
		return err
	}
	fmt.Printf("OK: pixels outside %v are byte-identical\n", rect)
	return nil
}

func cmdExport(args []string) error {
	fs := flag.NewFlagSet("export", flag.ContinueOnError)
	inPath := fs.String("in", "", "single native PNG input path")
	framesStr := fs.String("frames", "", "comma-separated native PNG frame paths")
	scale := fs.Int("scale", 16, "integer nearest-neighbour PNG upscale factor")
	outPath := fs.String("out", "", "output scaled PNG path (single input)")
	gifPath := fs.String("gif", "", "output animated GIF path")
	gifScale := fs.Int("gif-scale", 4, "integer nearest-neighbour GIF upscale factor")
	fps := fs.Float64("fps", 0, "GIF frames per second (overridden by -delays-ms)")
	delaysStr := fs.String("delays-ms", "", "comma-separated per-frame GIF delays in ms")
	bgStr := fs.String("bg", "", "optional solid GIF background hex (#rrggbb); omit for transparent")
	previewPath := fs.String("preview", "", "optional Night/Day preview sheet PNG output path")
	previewScale := fs.Int("preview-scale", 4, "integer scale factor for preview sheet")
	nightStr := fs.String("night", "#1f1d2e", "Madoromi Night hex colour for preview sheet")
	dayStr := fs.String("day", "#faf4ed", "Madoromi Day hex colour for preview sheet")
	if err := fs.Parse(args); err != nil {
		return err
	}

	var paths []string
	if *inPath != "" {
		paths = append(paths, *inPath)
	}
	if *framesStr != "" {
		for _, p := range strings.Split(*framesStr, ",") {
			p = strings.TrimSpace(p)
			if p != "" {
				paths = append(paths, p)
			}
		}
	}
	if len(paths) == 0 {
		return errors.New("export requires -in or -frames")
	}
	if *outPath == "" && *gifPath == "" && *previewPath == "" {
		return errors.New("export requires at least one of -out, -gif, or -preview")
	}

	// Parse and validate all flag values before opening or creating output files.
	if *outPath != "" && len(paths) != 1 {
		return errors.New("-out expects a single input sprite")
	}
	var gifOpts sprite.GIFOptions
	var gifBG *color.NRGBA
	if *gifPath != "" {
		gifOpts = sprite.GIFOptions{
			Scale:     *gifScale,
			FPS:       *fps,
			LoopCount: 0,
		}
		if *delaysStr != "" {
			for _, tok := range strings.Split(*delaysStr, ",") {
				ms, err := strconv.Atoi(strings.TrimSpace(tok))
				if err != nil {
					return fmt.Errorf("-delays-ms: %w", err)
				}
				gifOpts.DelaysMS = append(gifOpts.DelaysMS, ms)
			}
		}
		if *bgStr != "" {
			parsed, err := sprite.ParseHexColor(*bgStr)
			if err != nil {
				return fmt.Errorf("-bg: %w", err)
			}
			gifBG = &parsed
			gifOpts.Background = gifBG
		}
	}
	var night, day color.NRGBA
	if *previewPath != "" {
		var err error
		night, err = sprite.ParseHexColor(*nightStr)
		if err != nil {
			return fmt.Errorf("-night: %w", err)
		}
		day, err = sprite.ParseHexColor(*dayStr)
		if err != nil {
			return fmt.Errorf("-day: %w", err)
		}
	}

	sprites := make([]sprite.NativeSprite, 0, len(paths))
	for _, p := range paths {
		img, err := loadPNG(p)
		if err != nil {
			return err
		}
		ns, err := sprite.NewNativeSprite(img, nil)
		if err != nil {
			return fmt.Errorf("%s: %w", p, err)
		}
		sprites = append(sprites, ns)
	}

	if *outPath != "" {
		se, err := sprite.ExportScale(sprites[0], *scale)
		if err != nil {
			return err
		}
		if err := savePNG(*outPath, se.Image()); err != nil {
			return err
		}
		fmt.Println(*outPath)
	}

	if *gifPath != "" {
		f, err := os.Create(*gifPath)
		if err != nil {
			return err
		}
		if gifBG != nil {
			err = sprite.EncodeOpaqueGIF(f, sprites, gifOpts)
		} else {
			err = sprite.EncodeTransparentGIF(f, sprites, gifOpts)
		}
		if closeErr := f.Close(); err == nil {
			err = closeErr
		}
		if err != nil {
			_ = os.Remove(*gifPath)
			return err
		}
		fmt.Println(*gifPath)
	}

	if *previewPath != "" {
		sheet, err := sprite.RenderPreviewSheet(sprites, *previewScale, night, day)
		if err != nil {
			return err
		}
		if err := savePNG(*previewPath, sheet); err != nil {
			return err
		}
		fmt.Println(*previewPath)
	}

	return nil
}

func cmdRenderGrid(args []string) error {
	fs := flag.NewFlagSet("render-grid", flag.ContinueOnError)
	outPath := fs.String("out", "", "output .png or .gif path")
	scale := fs.Int("scale", 16, "integer nearest-neighbour scale factor")
	bgStr := fs.String("bg", "#26233a", "background hex colour (#rrggbb) or 'none' for transparent")
	fps := fs.Float64("fps", 0, "GIF frames per second (optional)")
	delayMS := fs.Int("delay-ms", 100, "default per-frame GIF delay in ms")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *outPath == "" || fs.NArg() == 0 {
		return errors.New("render-grid requires -out and at least one grid.txt[@ms] argument")
	}

	var bg *color.NRGBA
	if strings.ToLower(strings.TrimSpace(*bgStr)) != "none" && strings.TrimSpace(*bgStr) != "" {
		parsed, err := sprite.ParseHexColor(*bgStr)
		if err != nil {
			return fmt.Errorf("-bg: %w", err)
		}
		bg = &parsed
	}

	frames := make([]sprite.NativeSprite, 0, fs.NArg())
	delays := make([]int, 0, fs.NArg())
	hasCustomDelay := false
	for _, spec := range fs.Args() {
		pathPart := spec
		ms := *delayMS
		if idx := strings.LastIndexByte(spec, '@'); idx != -1 {
			parsedMS, err := strconv.Atoi(spec[idx+1:])
			if err != nil {
				return fmt.Errorf("invalid frame delay in %q: %w", spec, err)
			}
			pathPart = spec[:idx]
			ms = parsedMS
			hasCustomDelay = true
		}
		f, err := os.Open(pathPart)
		if err != nil {
			return err
		}
		ns, err := sprite.ParseLetterGrid(f)
		_ = f.Close()
		if err != nil {
			return fmt.Errorf("%s: %w", pathPart, err)
		}
		frames = append(frames, ns)
		delays = append(delays, ms)
	}

	ext := strings.ToLower(filepath.Ext(*outPath))
	if ext == ".gif" {
		if *scale < 1 {
			return fmt.Errorf("scale must be at least 1, got %d", *scale)
		}
		opts := sprite.GIFOptions{
			Scale:      *scale,
			FPS:        *fps,
			LoopCount:  0,
			Background: bg,
		}
		if hasCustomDelay || *fps <= 0 {
			opts.DelaysMS = delays
		}
		f, err := os.Create(*outPath)
		if err != nil {
			return err
		}
		if bg != nil {
			err = sprite.EncodeOpaqueGIF(f, frames, opts)
		} else {
			err = sprite.EncodeTransparentGIF(f, frames, opts)
		}
		if closeErr := f.Close(); err == nil {
			err = closeErr
		}
		if err != nil {
			_ = os.Remove(*outPath)
			return err
		}
		fmt.Printf("%s: %dx%d at %dx (%d frames)\n", *outPath, frames[0].Width(), frames[0].Height(), *scale, len(frames))
		return nil
	}

	if len(frames) != 1 {
		return errors.New("PNG output supports exactly one letter-grid input")
	}
	img, err := sprite.RenderGridWithBackground(frames[0], *scale, bg)
	if err != nil {
		return err
	}
	if err := savePNG(*outPath, img); err != nil {
		return err
	}
	fmt.Printf("%s: %dx%d at %dx\n", *outPath, frames[0].Width(), frames[0].Height(), *scale)
	return nil
}

func parseEditRect(s string) (image.Rectangle, error) {
	parts := strings.Split(s, ",")
	if len(parts) != 4 {
		return image.Rectangle{}, fmt.Errorf("expected x,y,w,h, got %q", s)
	}
	vals := make([]int, 4)
	for i, p := range parts {
		n, err := strconv.Atoi(strings.TrimSpace(p))
		if err != nil {
			return image.Rectangle{}, fmt.Errorf("invalid integer %q: %w", p, err)
		}
		vals[i] = n
	}
	if vals[2] <= 0 || vals[3] <= 0 {
		return image.Rectangle{}, fmt.Errorf("width and height must be positive, got %dx%d", vals[2], vals[3])
	}
	return image.Rect(vals[0], vals[1], vals[0]+vals[2], vals[1]+vals[3]), nil
}

func loadPNG(p string) (image.Image, error) {
	f, err := os.Open(p)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	img, err := png.Decode(f)
	if err != nil {
		return nil, fmt.Errorf("decode PNG %q: %w", p, err)
	}
	return img, nil
}

func savePNG(p string, img image.Image) error {
	f, err := os.Create(p)
	if err != nil {
		return err
	}
	err = sprite.EncodePNG(f, img)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		_ = os.Remove(p)
		return err
	}
	return nil
}
