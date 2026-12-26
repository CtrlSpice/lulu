# Repository instructions

## Orientation

| Need | Where to look |
| --- | --- |
| Asset galleries and directory layout | [README.md](README.md) |
| Checked-in Madoromi palettes | `tools/palettes/` |
| Declarative asset rules and exclusions | [tools/manifest.json](tools/manifest.json) |
| Sprite validation and export CLI | [tools/cmd/lulu/main.go](tools/cmd/lulu/main.go) |
| Format, vet, test, and sprite lint targets | [Makefile](Makefile) (`make help`) |

## Canonical grids and palettes

- Native pixel grids are `64x64` for standard character, friend, and costume sprites; `80x64` for waving flags; `96x64` for two-character scenes (`studio/friends/clawd/telescope/`, `studio/friends/qwen/stills/qwen-pelican*`); and `160x160` for `studio/friends/helium/liftoff/`.
- Canonical sprites, frames, sheets, and GIFs must have binary alpha (`0` or `255` only), zero anti-aliased fringes, and uniform integer pixel blocks (`16x` scaled PNGs, `6x` for `160x160` lift-off frames, `4x` for transparent GIFs).
- Preview and compare assets on Madoromi Night (`#1f1d2e`) and Madoromi Day (`#faf4ed`) from `tools/palettes/madoromi-surfaces.json`. Bind new palette-locked costumes and animations to checked-in palettes under `tools/palettes/` (`madoromi-inks-24.json`, `madoromi-fireball-32.json`, `madoromi-lulu-grid.json`).

## Tooling and generated exports

- Use `go run ./tools/cmd/lulu` (`check`, `snap`, `check-freeze`, `export`, `render-grid`) rather than hand-editing upscaled PNGs or adding ad-hoc scripts. Keep `tools/` pure Go standard library with zero third-party dependencies (`go.mod`).
- Always derive scaled PNGs from their native PNGs via nearest-neighbour export so native and scaled pairs stay 100% pixel-identical.
- Export transparent animated GIFs at `4x` nearest-neighbour scale with `DisposalBackground` (`2`), infinite loop (`LoopCount: 0`), and a dedicated transparent palette slot (`0`) that never collides with opaque dark inks.
- When editing a region of an existing sprite, preserve unchanged pixels byte-for-byte with `lulu snap -freeze-base ... -edit-rect ...` and verify with `lulu check-freeze`.

## Checks and repository policy

- Run `make check` before committing; do not weaken sprite, GIF, palette, or Markdown checks.
- Register every new canonical asset pattern in `tools/manifest.json`. Any individual asset exemption must name an exact relative path (no wildcards) and state a human-readable `reason`.
- Keep gallery READMEs (`README.md`, `flags/README.md`, `flags/f1/README.md`, `studio/friends/README.md`, `studio/costumes/*/README.md`) in sync with files on disk so relative links and item counts pass `make check`.
- Keep `reference.png`, `studio/hero/`, `studio/experiments/`, and `references/` clearly scoped as non-canonical references; preserve historical archives on the `pre-cleanup-archive` git tag.
- Write PR descriptions as 2–4 standalone present-tense bullets with bold lead-ins and no headings.
