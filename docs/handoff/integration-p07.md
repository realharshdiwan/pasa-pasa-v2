# Pasa — P-07 Atlas Runtime Integration Review & Handoff

- **Task**: P-07 integration review
- **Owner**: Local/System Agent (integration)
- **Source branch**: `work/browser-ui/atlas-runtime-integration`
- **Source commit**: `39e209bf2a55c16a892eabb3558964e4cac47973`
- **Base**: `work/local-foundation-blender-pipeline` @ `6268fe318b44c347cfb8078c90930e191d388aa4` (P-03)
- **Integration branch**: `integration/pasa-next`
- **Merge commit**: `f4f6382f2257bb6b07a71f23d31a5e491c113e9c`
- **Date**: 2026-12-05
- **Status**: **Merged and verified**

---

## 1. Repository State

| Item | Actual State |
| :--- | :--- |
| Source ref (remote) | `refs/heads/work/browser-ui/atlas-runtime-integration` = `39e209b` |
| Base ref (remote) | `refs/heads/work/local-foundation-blender-pipeline` = `6268fe3` |
| Source ancestry | `39e209b` is a direct descendant of `6268fe3` |
| Integration branch | Created locally from `6268fe3`, then merged `39e209b` with `--no-ff` |
| Merge conflicts | **None** (clean `ort` merge) |
| Working tree before docs | Clean |
| `main` | Untouched (`d1e5a60`) |
| History | No force-push, no rewrite |

The merge commit has two parents: `6268fe3` (P-03 foundation) and `39e209b`
(P-07). The integrated tree is identical to `39e209b` plus documentation.

---

## 2. P-07 Diff Summary

| File | Change |
| :--- | :--- |
| `src/utils/miniatureAtlas.ts` | +723 — manifest loading, 4-atlas LRU, leases, request tokens, canvas slicing |
| `src/utils/miniatureAtlas.test.ts` | +286 — manifest, LRU, stale decode, failure, memory tests |
| `src/utils/useMiniatureAtlas.ts` | +45 — React subscription/lease hook |
| `src/utils/miniatureRenderer.ts` | +247/-? — atlas-first resolution, cache source accounting, Konva memory registry |
| `src/components/PieceToken.tsx` | +245/-? — atlas `crop` rendering, fallback, origin/dormant overlays |
| `src/components/Board.tsx` | +85 — miniatures layer ref, HiDPI smoothing, backing-store snapshot |
| `src/components/MiniaturePreview.tsx` | +72 — atlas-backed DOM preview with error fallback |
| `src/components/AtelierStore.tsx` | +20 — preview-aware atlas loading |
| `src/components/PashakaStick.tsx` | +37 — Konva stage memory snapshot |

Total: **9 files, +1627 / -133**.

---

## 3. Audit

### Atlas loading

- Manifest is fetched from `/assets/miniatures/manifest.json`, structurally
  validated (`schemaVersion`, atlases, cells, sprite bounds), and indexed by
  `finish__army` plus a per-piece cell map.
- Requests made before the manifest resolves are queued in
  `pendingPreManifest` and flushed after `applyManifest`.
- Fetch/schema failures set a terminal `error` state; atlas loads are skipped
  and the procedural fallback is used.
- Per-atlas failures (HTTP error, decode error, wrong natural dimensions) are
  recorded in `failedIds` so the component falls back instead of retrying in a
  loop.
- `Image.decoding = 'async'` and `img.decode()` are used where available, with
  a dimension-checked fallback when `decode()` rejects.

### LRU eviction

- Capacity comes from `budgets.maxConcurrentAtlases`, clamped to 4.
- Eviction prefers unleased records; ties break on oldest `lastAccessedSeq`.
- Evicted records are removed from the map, their request token invalidated,
  handlers nulled, and `img.src` cleared.
- **Finding (low severity):** if every resident record is leased, the loop
  still evicts the oldest leased record. With the current app this is bounded:
  the live board uses at most four army atlases, Atelier previews are
  lobby-only, and non-previewed Atelier cards use `if-cached` (no load).
  A future screen that requests a fifth atlas during a match could evict a
  board atlas; the board would then fall back to procedural until remount.

### React lifecycle cleanup

- `useMiniatureAtlasSprite` subscribes to the manager, acquires a lease for
  `mode='always'`, and releases both on cleanup with an `active` guard.
- `PieceToken` renders the atlas image only when `atlasSprite` exists, otherwise
  a `forceProcedural` canvas; no stale sprite is shown across finish changes.
- `MiniaturePreview` resets `imgFailed` when atlas inputs change and falls back
  to SVG projection if the decoded data URL errors.
- `Board` and `PashakaStick` unregister their Konva memory snapshots on unmount.
- Sprite-cache entries zero their canvas dimensions on replacement, eviction, and
  clear, releasing backing stores.
- **Finding (low severity):** `acquireLease` only increments an existing
  record. If it runs before the manifest resolves, the request is queued and no
  record exists yet, so the lease is not attached when the record is later
  created. In practice cap 4 covers the four live army atlases, but this weakens
  LRU protection. Recommended hardening: carry pending lease counts into record
  creation (and consider refusing eviction when all residents are leased).

### Stale decoding

- Every request gets a monotonically increasing `requestToken`.
- `onload`/`onerror`/`decode()` callbacks compare the captured token with the
  current record; mismatches increment `staleDropCount` and release the image
  without touching the active finish.
- `evictRecord` sets the token to `-1` and nulls handlers before clearing
  `src`, so late callbacks cannot resurrect an evicted atlas.
- Covered by the "drops stale delayed decode() settlements" test.

### Konva cropping

- `PieceToken` uses `KonvaImage` with `crop={cell.sprite}` (`320×320`) and
  `computeAspectFitRect` for the destination tile, preserving the transparent
  cell padding and square aspect.
- `sliceAtlasCellToCanvas` uses the same fit logic and a two-step downscale when
  reducing by more than 2×, with high smoothing quality.
- No runtime pixel tinting is applied to the pre-lit sprites; conquered-origin
  and dormant indicators are drawn as non-tinting vector overlays.
- **Finding (informational):** the path is correct for the current 1:1 cells.
  If the manifest ever emits non-square cells, `computeAspectFitRect` handles
  it, but the two-step downscale branch assumes square scratch canvases.

### Procedural fallback

- `renderMiniatureCanvas(..., forceProcedural: true)` is used whenever the atlas
  is unavailable, preserving the existing `miniatureMesh` pipeline.
- If an atlas is evicted but its sliced canvas is still in the sprite cache, the
  cached atlas slice continues to be returned; otherwise the procedural canvas
  is rendered and cached under the same key.
- Once a component has fallen back because its atlas was evicted, the hook does
  not re-request on notification; it stays procedural until remount or a
  finish/army change. This is graceful but not self-healing (see LRU finding).
- `MiniaturePreview` falls back to the SVG triangle projection if the atlas data
  URL errors.

### Memory accounting

- Atlas stats report loaded/loading/failed counts, decoded bytes, mipmapped GPU
  estimate, eviction and stale-drop counters, and active ids.
- Sprite cache reports entry count, RGBA bytes, atlas vs procedural counts, and
  data-URL counts.
- `Board` and `PashakaStick` register Konva layer backing-store and cached-node
  bytes via guarded private Konva accessors.
- `getMiniatureMemoryReport()` aggregates atlas + sprite + Konva totals and is
  exposed as `window.__PASA_MEMORY__` in the browser.
- Budget math matches P-03: 2,048,000 B per atlas, 8,192,000 B per finish,
  32,768,000 B for all 16.
- **Finding (informational):** runtime does not verify the manifest `sha256`.
  Build-time validation does; runtime trusts same-origin assets. Add runtime
  checksum verification only if asset hosting becomes untrusted.

### Other observations

- `ensureManifest` is a singleton promise; a `clear()` during an in-flight
  fetch does not cancel the promise, so the late resolution can re-apply the
  manifest. This is reachable only through test/dev `clearAllMiniatureCaches`,
  not the normal app lifecycle.
- `getReadySprite` increments the access sequence during render; harmless, but
  concurrent rendering can skew LRU recency slightly.
- `Board` sets `Konva.pixelRatio` globally, intentionally affecting all stages.

---

## 4. Solidity Diagnostic Investigation

**Diagnostic:**

```
error: expected base class or modifier, found abstract contract
   ╭▸ src/PasaEscrow.sol:91:33
91 │     ) EIP712("PasaEscrow", "1") Ownable(initialOwner) {
```

**Conclusion: Foundry `solar` linter false positive. Not a compiler error and
not a contract bug.**

Evidence:

1. OpenZeppelin Contracts **5.6.1** declares
   `abstract contract Ownable is Context` with
   `constructor(address initialOwner)`.
2. `PasaEscrow` inherits `Ownable2Step`, which inherits `Ownable`; invoking
   `Ownable(initialOwner)` in the constructor's base-initializer list is valid
   Solidity for an abstract base.
3. `forge build --no-lint --force` compiles 50 files with Solc 0.8.24 and exits
   **0** ("Compiler run successful!").
4. `forge test` runs **6/6** tests and exits **0**, including the EIP-712
   cross-compatibility test.
5. `forge lint` exits **1**, and `forge build` (with the post-build lint step)
   exits **1**, but the diagnostic explicitly says:
   `note: internal lint engine failure (compilation itself succeeded).`
6. This is pre-existing: the same diagnostic was recorded in the P-02 baseline
   before P-07.

No contract change was made. If Foundry's lint-on-build must exit 0 in CI, the
tooling fix is to disable/exclude that lint rule in `contracts/foundry.toml` or
run `forge build --no-lint`; that is a separate, owner-approved tooling decision.

---

## 5. Verification (actual results)

All commands run on `integration/pasa-next` at merge commit `f4f6382`.

| Check | Command | Result |
| :--- | :--- | :--- |
| Unit tests | `bun run test` | **PASS** — 11 files, **55/55** tests, exit 0 |
| TypeScript | `bun run lint` | **PASS** — `tsc --noEmit`, exit 0 |
| Production build | `bun run build` | **PASS** — 319 ms, exit 0; pre-existing >500 kB chunk warning |
| Contract tests | `forge test --root contracts` | **PASS** — 6/6, exit 0; emits the solar false positive |
| Atlas validation | `python3 scripts/blender/validate_miniatures.py` | **PASS** — 16 atlases, 1600×320 RGBA |
| Dev server health | `GET /api/health` | **PASS** — `{"ok":true,"rooms":0}` |
| Manifest served | `GET /assets/miniatures/manifest.json` | **PASS** — HTTP 200 |
| Atlas served | `GET /assets/miniatures/pasa_miniatures_traditional_carved_red.png` | **PASS** — HTTP 200, 520,254 bytes |
| Production bundle | `dist/assets/miniatures/` | **PASS** — 16 PNGs + manifest copied |

No integration conflicts were encountered. The procedural renderer remains in
place and is still exercised for loading, failures, and eviction.

---

## 6. Known Limitations / Recommended Follow-ups

1. **Pending lease loss (low).** Leases acquired before the manifest resolves
   are not attached to the record. Carry pending lease counts into record
   creation; consider not evicting when all residents are leased.
2. **Evicted active atlas does not self-heal (low).** A mounted component that
   loses its atlas stays on the procedural fallback until remount or finish
   change. Re-request on notification if the atlas is missing and `mode` is
   `always`.
3. **Stale manifest promise after `clear()` (test/dev only).** Add a manifest
   generation token if `clear()` can race a fetch outside tests.
4. **No runtime SHA-256 verification (informational).** Build-time validation
   covers integrity; add runtime verification only for untrusted hosting.
5. **Solar lint false positive (pre-existing tooling).** Decide separately
   whether CI should use `--no-lint` or exclude the rule.

None of these block P-08's visual QA; all are hardening items.

---

## 7. Commits

| Commit | Description |
| :--- | :--- |
| `6268fe3` | P-03 foundation (base) |
| `39e209b` | P-07 source commit |
| `f4f6382` | Integration merge on `integration/pasa-next` |
| *(next)* | Docs update: WORK_QUEUE + this report |

`integration/pasa-next` was created from the P-03 foundation and merged P-07
with `--no-ff`; no history was rewritten.

---

## 8. Next Action

P-07 is integrated. **P-08 remains blocked by P-05 and P-06**, which in turn
depend on the P-04 Supabase contract work. Do not start P-04 or P-08 from this
review. When P-05/P-06 are ready, merge them into `integration/pasa-next` and
run the full cross-viewport QA (1440×900, 768×1024, 390×844) including live
Supabase Auth, guest claim, ranked match transaction, and atlas rendering.
