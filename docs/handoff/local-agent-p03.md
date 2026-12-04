# Pasa — Local Agent P-03 Blender Miniature Atlas Pipeline

- **Task**: `P-03` — Blender offline 3D sculpture & sprite atlas pipeline
- **Owner**: Local/System Agent
- **Branch**: `work/local-foundation-blender-pipeline` (from `82650f6`)
- **Commit**: `a635118cf3e63b26ce1141a3a616740c43003e48`
- **Date**: 2026-12-05
- **Status**: **Done**

> Branch note: `work/local-foundation/blender-pipeline` cannot coexist with the
> existing `work/local-foundation` ref (Git cannot have both a branch and a
> directory of the same name). The branch was named
> `work/local-foundation-blender-pipeline` instead. No history was rewritten,
> and `work/local-foundation` (P-02) is untouched.

---

## 1. Repository State

| Item | Actual State |
| :--- | :--- |
| Base | `work/local-foundation` @ `82650f6` (P-02) |
| Working branch | `work/local-foundation-blender-pipeline` |
| P-03 commit | `a635118` |
| Working tree after commit | Clean |
| `main` | Untouched |
| Remote | Branch is local only; `git push` still needs HTTPS credentials |
| Ownership boundaries | No changes to `src/`, `server.ts`, engine, DB migrations, server APIs, contracts, or frontend components |

---

## 2. Deliverables

| Path | Purpose |
| :--- | :--- |
| `scripts/blender/pasa_config.py` | Canonical pieces, armies, finishes, camera, render settings, output paths |
| `scripts/blender/pasa_materials.py` | sRGB→linear conversion, per-role Principled materials, finish surfaces |
| `scripts/blender/pasa_models.py` | Deterministic lathe/extrusion/tube sculpts for all five pieces |
| `scripts/blender/build_miniatures.py` | Scene setup, variant material assignment, 16-atlas render |
| `scripts/blender/generate_manifest.py` | Manifest derived from actual PNG bytes |
| `scripts/blender/validate_miniatures.py` | Stdlib PNG/manifest validation |
| `scripts/blender/png_utils.py` | PNG decode, alpha bbox/coverage, metadata stripping |
| `scripts/blender/build_all.sh` | `render → manifest → validate` runner |
| `public/assets/miniatures/pasa_miniatures_<finish>_<army>.png` | 16 transparent atlases |
| `public/assets/miniatures/manifest.json` | Machine-readable sprite/UV manifest + budgets |
| `docs/blender-miniature-pipeline.md` | Pipeline, schema, memory budgets, extension guide |
| `docs/WORK_QUEUE.md` | P-03 marked Done with actual branch/commit context |

---

## 3. Pipeline Summary

**Pieces** (`raja`, `gaja`, `ashva`, `nauka`, `padati`) are sculpted from
deterministic primitives on a shared plinth, joined into one object per piece,
and assigned eight material roles: `body`, `plinth`, `origin_collar`,
`armor_trim`, `ivory`, `crest`, `accent`, `dark`. Masters are authored once and
shared across all variants; each render duplicates the object and overrides
material slots by role (`OBJECT` slot links), so geometry is never rebuilt per
finish.

**Finishes** use the existing Atelier IDs: `traditional_carved`,
`gilded_royal`, `ganga_terracotta`, `minimal_war_room`. **Armies** use the
authoritative pigments from `src/utils/pieceArt.ts` (`red #E04842`,
`blue #2F86EB`, `yellow #EBB528`, `green #2EB374`) plus their rim/highlight/
origin-ring colours.

**Render**: orthographic camera at 28° pitch and −12° yaw, 6.2-unit ortho
width, 320 px per piece, fixed three-point studio lighting, transparent film,
Cycles CPU, 64 samples, fixed seed, Standard view transform, 8-bit RGBA PNG.

**Atlas**: 1600 × 320 px, five 320 px cells in fixed order, one row. Each cell
matches the largest existing sprite bucket (160 CSS px at 2× DPR = 320 device
px).

**Manifest**: generated from the PNG bytes, including per-atlas SHA-256, byte
size, decoded/mipmapped memory, per-cell `sprite {x,y,width,height}`, tight
`content` alpha bounds, and coverage. `sprite` is the Konva slice rect; `content`
supports tighter layout and hit-testing.

**Determinism**: the runner defaults to `PASA_DETERMINISTIC=1` (no adaptive
sampling, no denoiser) and `PASA_THREADS=1`. Blender's per-run `Date` /
`RenderTime` text chunks are stripped after render.

---

## 4. Verification

All commands run from the repository root.

| Check | Command | Result |
| :--- | :--- | :--- |
| Full pipeline | `./scripts/blender/build_all.sh` | **PASS** — 16 atlases rendered, manifest written, validation passed (~56 s) |
| Atlas validation | `python3 scripts/blender/validate_miniatures.py` | **PASS** — 16 atlases, 1600×320 RGBA |
| Byte reproducibility | run `build_all.sh` twice, compare `shasum -a 256` of all PNGs + manifest | **PASS** — identical |
| Unit tests | `npm test` | **PASS** — 10 files, 49/49 tests |
| TypeScript | `npm run lint` (`tsc --noEmit`) | **PASS** — exit 0 |
| Production build | `npm run build` | **PASS** — 320 ms; pre-existing >500 kB chunk warning |
| Contract tests | `~/.foundry/bin/forge test --root contracts` | **PASS** — 6/6 `PasaEscrowTest`; exit 0 |

### Validation coverage

- Atlas dimensions, bit depth, colour type, and non-interlaced encoding.
- Byte size and SHA-256 match against the manifest.
- Every cell non-empty with alpha coverage in `[0.02, 0.95]`.
- Minimum 2 px content margin per cell; measured minimum is **16 px**.
- Manifest `sprite`/`content`/coverage values match decoded pixels.
- Transparent atlas corners and a transparent/opaque pixel mix.
- All 16 expected files present; no unexpected PNGs.
- Budget arithmetic matches atlas geometry.

Measured content bounds (identical across finishes because silhouettes are
geometry-driven):

| Piece | Content | Min margin | Coverage range |
| :--- | :--- | ---: | ---: |
| `raja` | 208 × 277 px | 16 px | 0.349 |
| `gaja` | 225 × 269 px | 16 px | 0.372 |
| `ashva` | 217 × 286 px | 16 px | 0.374 |
| `nauka` | 223 × 245 px | 16 px | 0.345 |
| `padati` | 194 × 218 px | 16 px | 0.241 |

---

## 5. Memory Budget

Decoded RGBA = `width × height × 4`; GPU estimate includes 4/3 mipmap overhead.

| Scope | Decoded | GPU with mipmaps |
| :--- | ---: | ---: |
| One atlas | 2,048,000 B (1.95 MiB) | 2,730,666 B (2.60 MiB) |
| One finish (4 armies) | 8,192,000 B (7.81 MiB) | 10,922,666 B (10.42 MiB) |
| All 16 atlases | 32,768,000 B (31.25 MiB) | 43,690,666 B (41.67 MiB) |

On-disk footprint is ~7.9 MB for all 16 PNGs plus the manifest. The manifest
sets `maxConcurrentAtlases: 4` because a finish switch needs at most one
finish's four armies; `P-07` must measure the real decoded + cached-slice +
Konva backing-store peak in the browser.

---

## 6. Decisions & Notes

- `gilded_royal` uses an obsidian body with gold trim; `ganga_terracotta` uses
  a per-army terracotta mix; `minimal_war_room` uses army pigment with silver
  alloy trim. All four finishes are visually distinct across all four armies.
- The plinth uses the army rim colour with a thin origin-ring accent so pieces
  remain identifiable by army without a large pale base.
- The procedural renderer (`src/utils/miniatureRenderer.ts`) and mesh
  definitions (`src/utils/miniatureMesh.ts`) were **not modified**; they remain
  the runtime fallback.
- Generated PNGs are committed as deliverables. Python `__pycache__/` and
  `*.pyc` were added to `.gitignore`.
- No external/hosted assets and no network access are used at render time.

---

## 7. Known Limitations

- CPU Cycles only; no GPU render path.
- Single-row atlas; adding pieces grows width by 320 px.
- Sprites are pre-lit studio renders; do not runtime-tint them. Use the
  per-army atlases.
- Denoising is disabled for byte reproducibility. At 64 samples the sprites are
  clean at display size; raise `PASA_SAMPLES` if a future finish needs more.
- The branch is local only until GitHub credentials are available.

---

## 8. Next Action

`P-03` is complete and unblocks `P-07` (runtime atlas slicing into `PieceToken` /
`miniatureRenderer.ts` with the procedural fallback preserved). Use the
manifest's per-cell `sprite` rects and `sha256` values as the integration
contract. `P-04` remains blocked on the owner's database strategy decision; it
was not started here, and neither was `P-07`.
