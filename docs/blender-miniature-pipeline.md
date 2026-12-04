# Blender Miniature Sprite Pipeline

Offline, headless Blender pipeline that sculpts the five Chaturaji divisions and
renders transparent sprite atlases for every finish × army combination. It is
the asset half of `P-03`; runtime slicing and Konva integration are `P-07`.

## Scope

- Five pieces: `raja`, `gaja`, `ashva`, `nauka`, `padati`.
- Four finishes: `traditional_carved`, `gilded_royal`, `ganga_terracotta`,
  `minimal_war_room`.
- Four armies: `red`, `blue`, `yellow`, `green`.
- 16 atlases, one per finish × army.
- Output: `public/assets/miniatures/pasa_miniatures_<finish>_<army>.png`
  plus `public/assets/miniatures/manifest.json`.

The existing procedural TypeScript renderer (`src/utils/miniatureRenderer.ts`)
is untouched and remains the runtime fallback. No engine, database, server, or
frontend ownership area is modified by this pipeline.

## Requirements

- Blender 5.3.0 (tested) on macOS arm64. Blender 4.x should work; the scripts
  avoid version-specific operators where possible.
- Python 3.10+ on `PATH` for manifest generation and validation (stdlib only).
- No network access, no external assets, no image libraries required at build
  or validation time.

On macOS, invoke Blender through the Homebrew wrapper or the app binary:

```bash
# preferred
blender --version

# if the wrapper is unavailable
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender ./scripts/blender/build_all.sh
```

A raw symlink to the bundled binary can break Blender's Python
(`No module named 'encodings'`); use the wrapper or full app path.

## Build

```bash
./scripts/blender/build_all.sh
```

The runner renders all 16 atlases, writes the manifest from the actual PNG
bytes, and validates the result. It exits non-zero on the first failed check.

Deterministic defaults (byte-reproducible output):

```bash
PASA_DETERMINISTIC=1   # no adaptive sampling, no denoiser
PASA_THREADS=1         # pin CPU render threads
```

Override for faster previews:

```bash
PASA_DETERMINISTIC=0 PASA_THREADS=8 \
  PASA_FINISHES=traditional_carved PASA_ARMIES=red \
  blender -b --factory-startup --python-exit-code 1 \
  --python scripts/blender/build_miniatures.py
```

`PASA_FINISHES`, `PASA_ARMIES`, and `PASA_SAMPLES` accept comma-separated
subsets / an integer override. Subsets are for previews; the manifest and
validator always expect the full 16-atlas set.

## Atlas geometry and pixel density

| Property | Value |
| :--- | :--- |
| Cell | 320 × 320 px |
| Columns | 5 (one per piece, fixed order) |
| Rows | 1 |
| Atlas | 1600 × 320 px |
| Colour | 8-bit RGBA, non-interlaced PNG |
| Background | Transparent (`film_transparent`) |
| Camera | Orthographic, 28° pitch, −12° yaw |
| Ortho width | 6.2 world units |
| Pixels per world unit | ≈ 258 px |
| View height | 1.24 world units |

Piece order is `raja`, `gaja`, `ashva`, `nauka`, `padati` left to right. The
cell is sized for the largest existing sprite bucket (160 CSS px at 2× DPR =
320 device px), so a cell renders 1:1 at the largest supported display size.
Smaller buckets (64/96/128 CSS px) are downscaled by the browser.

Representative alpha content bounds (identical across finishes because the
silhouette is geometry-driven):

| Piece | Content size | Min margin |
| :--- | :--- | :--- |
| `raja` | 208 × 277 px | ≥ 16 px |
| `gaja` | 225 × 269 px | ≥ 16 px |
| `ashva` | 217 × 286 px | ≥ 16 px |
| `nauka` | 223 × 245 px | ≥ 16 px |
| `padati` | 194 × 218 px | ≥ 16 px |

## Memory budget

Decoded RGBA bytes = `width × height × 4`. Mipmap GPU estimate = decoded × 4/3.

| Scope | Decoded | GPU with mipmaps |
| :--- | ---: | ---: |
| One atlas | 2,048,000 B (1.95 MiB) | 2,730,666 B (2.60 MiB) |
| One finish (4 armies) | 8,192,000 B (7.81 MiB) | 10,922,666 B (10.42 MiB) |
| All 16 atlases | 32,768,000 B (31.25 MiB) | 43,690,666 B (41.67 MiB) |

On-disk PNGs are ~475–525 KB each, ~7.9 MB for the full set. The manifest
records `maxConcurrentAtlases: 4`: at most one finish's four armies are needed
at a time during an Atelier finish switch, so the realistic peak is the
"one finish" row, not all 16 atlases. `P-07` is responsible for measuring
actual decoded atlas + cached slice + Konva backing-store totals in the browser.

## Manifest schema

`manifest.json` is generated from the PNG bytes, never hand-edited. Top-level
fields:

- `schemaVersion`, `pipelineVersion`, `generator` — provenance and render
  settings.
- `atlas` — `width`, `height`, `columns`, `rows`, `cellSize`.
- `pieces`, `armies`, `finishes` — canonical order and labels/pigments.
- `budgets` — decoded and mipmapped byte estimates for one atlas, one finish,
  and all atlases.
- `atlases[]` — one entry per finish × army:
  - `id`, `finish`, `army`, `file`, `url`
  - `width`, `height`, `bytes`, `sha256`
  - `decodedBytes`, `gpuBytesWithMipmaps`
  - `cells[]` — `piece`, `index`, `sprite {x,y,width,height}`,
    `content {x,y,width,height}` (tight alpha bounds inside the cell),
    `coverage` (fraction of cell with alpha above threshold).

`sprite` is the rect a Konva `Sprite` should slice. `content` is optional
metadata for tighter layout, hit-testing, or shadow anchoring. `sha256` lets
the runtime detect a stale or corrupted asset.

## Validation

`python3 scripts/blender/validate_miniatures.py` decodes each PNG with a
stdlib-only reader and fails on any of:

- missing/extra atlas files, invalid JSON, schema or order mismatch;
- wrong dimensions, bit depth, colour type, or interlace method;
- byte-size or SHA-256 mismatch against the manifest;
- empty cell, or content touching a cell edge (minimum 2 px margin);
- coverage outside `[0.02, 0.95]`;
- manifest content bounds or coverage not matching decoded pixels;
- non-transparent atlas corners;
- budget arithmetic mismatch.

The validator prints a PASS summary with atlas count and memory budgets, or a
FAIL list and exit code 1.

## Determinism

With the runner defaults the full build was verified to reproduce all 16 PNGs
and `manifest.json` byte-for-byte across consecutive runs. Two things make that
possible:

1. Fixed scene: object order, camera, lights, samples, seed, Standard view
   transform, fixed exposure.
2. `PASA_DETERMINISTIC=1` disables adaptive sampling and the denoiser, and
   `PASA_THREADS=1` removes thread-order floating-point variance. Blender's
   per-run `Date` / `RenderTime` text chunks are stripped after render.

Denoising is intentionally off. At 64 samples the 320 px sprites are clean at
display size; if a future finish needs more polish, raise `PASA_SAMPLES` rather
than re-enabling the denoiser, which reintroduces 1-LSB drift.

## Layout

```
scripts/blender/
  pasa_config.py          # colours, finishes, camera, render, output paths
  pasa_materials.py       # sRGB→linear, per-role Principled materials
  pasa_models.py          # deterministic lathe/extrusion/tube sculpts
  build_miniatures.py     # scene setup, variant assignment, atlas render
  generate_manifest.py    # manifest derived from PNG bytes
  validate_miniatures.py  # pixel/manifest validation
  png_utils.py            # stdlib PNG decode, alpha bbox, metadata strip
  build_all.sh            # render → manifest → validate
public/assets/miniatures/
  pasa_miniatures_<finish>_<army>.png
  manifest.json
```

## Extending

- **New piece**: add its id to `PIECE_ORDER` in `pasa_config.py` (atlas width
  grows by 320 px), add a builder to `_BUILDERS` in `pasa_models.py`, and
  ensure it uses only roles from `MATERIAL_ROLES`. Re-render and validate.
- **New finish**: add an entry to `FINISHES` with all surface/crest fields,
  then append its id to `FINISH_ORDER`. The manifest picks it up automatically.
- **New army**: add pigment fields to `ARMIES` and its id to `ARMY_ORDER`.
- **Geometry changes**: keep every part assigned to an existing material role.
  `assign_variant_materials` maps slots by role name, so a new role must be
  added to `MATERIAL_ROLES` and both material builders.

## Limitations

- CPU Cycles only; no GPU render path is configured.
- The atlas is a single row of five cells. Adding pieces increases width; keep
  the cell size at 320 px unless the runtime buckets change.
- Sprites are pre-lit studio renders. Runtime tinting should be avoided; use
  the per-army atlases instead.
- This pipeline does not modify or replace the procedural renderer. `P-07`
  wires the atlases into the runtime with the fallback preserved.
