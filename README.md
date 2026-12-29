# Lulu pixel lab

Canonical pixel-art model sheets, animations, and reference assets for Lulu the four-legged axolotl mascot on a `64x64` grid, previewed across Madoromi Night (`#1f1d2e`) and Madoromi Day (`#faf4ed`).

![Master showcase of four-legged Lulu turnaround views, facial expressions, attitude poses, and OTel telescope sprite](studio/quad/lulu-master-showcase.png)

## Animation loops

| Walk cycle (`6 fps`) | Curled nap (`0.75 fps`) | OTel telescope (`1.5 fps`) | Lulu & Clawd telescope lift (`1 fps`) |
| --- | --- | --- | --- |
| ![Four-frame quadruped walk cycle](studio/quad/walk/lulu-walk-cycle.gif) | ![Two-frame curled nap loop with breathing swell and zed bubble](studio/quad/keys/lulu-nap-key-test.gif) | ![Two-frame telescope loop with lens glint and tail-tip wag](studio/otel-desktop-viewer/lulu-telescope-preview.gif) | ![Four-pose loop of Lulu hoisting Clawd up to peek through the telescope](studio/friends/clawd/telescope/lulu-clawd-telescope.gif) |

| Skeptical head-cock (`2.7 s`) | Puppy play-bow wag (`6 fps`) | Startled alert (`2.2 s`) | Joyful bounce (`0.6 s`) |
| --- | --- | --- | --- |
| ![Skeptical head-cock and slow deadpan blink](studio/quad/reactions/lulu-skeptical-loop.gif) | ![Puppy play-bow happy tail wag](studio/quad/reactions/lulu-play-bow-loop.gif) | ![Startled alert jump-settle](studio/quad/reactions/lulu-startled-loop.gif) | ![Joyful happy bounce](studio/quad/reactions/lulu-joy-loop.gif) |

| Chequered flag (`8 fps`) | Non-Binary Pride (`8 fps`) | Progress Pride (`8 fps`) | Rainbow Pride (`8 fps`) |
| --- | --- | --- | --- |
| ![Six-frame waving chequered flag loop](flags/f1/checkered/lulu-checkered.gif) | ![Six-frame waving Non-Binary Pride flag loop](flags/nonbinary/lulu-nonbinary.gif) | ![Six-frame waving Progress Pride flag loop](flags/progress/lulu-progress.gif) | ![Six-frame waving Rainbow Pride flag loop](flags/rainbow/lulu-rainbow.gif) |

Browse and download all ten Pride flags in the [waving flags gallery](flags/README.md), all ten race signals in the [F1 flags gallery](flags/f1/README.md), and all fifteen AI model companions in the [friends gallery](studio/friends/README.md).

## Studio layout

- `studio/quad/`: four-legged `64x64` turnaround (`quad-turnaround-sheet.png`), sitting poses, master showcase (`lulu-master-showcase.png`), and animation subdirectories:
  - `expressions/`: six core facial expressions and `lulu-expression-sheet.png`.
  - `poses/`: six attitude and prop poses and `lulu-pose-sheet.png`.
  - `keys/`: two-frame key pose tests and idle loops for walk, curled nap, and telescope.
  - `walk/`: four-frame pass-through quadruped walk cycle (`walk-0.png` through `walk-3.png`, `lulu-walk-cycle-sheet.png`, and `lulu-walk-cycle.gif`).
  - `reactions/`: four-frame reaction and secondary motion loops for skeptical head-cock, puppy play-bow tail wag, startled alert jump-settle, and joyful happy bounce.
- `flags/`: self-serve folders for ten Pride waving flags (`nonbinary`, `rainbow`, `progress`, `trans`, `lesbian`, `bisexual`, `pansexual`, `asexual`, `aromantic`, and `intersex`) in [flags/README.md](flags/README.md), plus ten F1 flags in [flags/f1/README.md](flags/f1/README.md).
- `studio/otel-desktop-viewer/`: canonical `64x64` and `1024x1024` (`16x` nearest-neighbour) telescope-peering Lulu sprites and `1.5 fps` loop saved for `otel-desktop-viewer`.
- `studio/friends/`: `64x64` and `1024x1024` hero sprites for fifteen AI model friends (`clawd`, `deepseek`, `qwen`, `wilbur`, `minimax`, `gemini`, `nanobanana`, `kimi/kimi-ball-hero.png` plus Kimi in his Mercedes F1 car at `kimi/kimi-hero.png`, `luna`, `terra`, `sol`, `hydrogen`, `helium`, `carbon`, and `neon`), plus pelican companion sprites (`pelican/`), friend stills (`qwen/stills/`), and animations (`clawd/telescope/`, `helium/liftoff/`), documented in [studio/friends/README.md](studio/friends/README.md).
- `studio/costumes/`: themed costume variants for Lulu, starting with 2016 champion Nico Rosberg in [studio/costumes/nico-rosberg/README.md](studio/costumes/nico-rosberg/README.md).
- `studio/banners/`: multi-platform pixel-art profile and social banner scenes featuring Lulu and friends, starting with the snowy winter computer lab in [studio/banners/winter-lab/README.md](studio/banners/winter-lab/README.md).
- `studio/experiments/`: early four-legged concept and Spider-Verse style exploration.
- `references/`: earlier `32px/`, `48px/`, and `motion/` reference grids.
- `tools/`: pure Go `lulu` CLI (`check`, `snap`, `check-freeze`, `export`, `render-grid`), checked-in palettes (`tools/palettes/`), and asset manifest (`tools/manifest.json`); run `make check` to execute all validation checks.

## Contribute

Bug reports and ideas are welcome in GitHub issues, though I am not taking outside pull requests.

## Archive

All earlier experiments, checkpoints, and scratch scripts are preserved on the `pre-cleanup-archive` git tag.
