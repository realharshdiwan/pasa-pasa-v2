# Pasa — Architectural & Product Decisions Log

Decisions recorded here are locked across both the Local/System Agent and Browser Agent. Do not reverse these choices independently without explicit project-owner approval.

---

## DEC-01: Single Persistence Stack — Extend Existing Supabase Project
- **Decision**: Extend the existing Supabase PostgreSQL + Auth + RLS + `equip_cosmetic` architecture rather than introducing Firebase or any parallel database.
- **Constraints**:
  - Inspect live migration history (`001_competitive_schema.sql`, `002_atelier_seed.sql`, `003_tournament_claims.sql`) before allocating new migration numbers (`004_*`).
  - Use restricted column-level `GRANT`s or validated `SECURITY DEFINER` RPCs for profile/preference edits—never rely on `UPDATE` RLS `with check` alone as column ACL.
  - Protect `equipped_loadout`, `seasonal_crest`, `ratings`, `matches`, `user_inventory`, and `payment_orders` from client tampering.
  - Require cryptographic wallet signature verification for wallet binding.
  - Handle guest & bot seats cleanly with null/distinct references so foreign keys to `auth.users` never break during `syncMatchToSupabase`.
  - Keep `SUPABASE_SERVICE_ROLE_KEY` strictly server-side; authenticate WebSocket `JOIN` requests and guest history claiming atomically/idempotently via server-issued signed guest receipts.

## DEC-02: Offline Blender 3D Sprite Atlases + Procedural Fallback (No Three.js)
- **Decision**: Use **Blender** (offline headless reproducible Python scripts) for sculpting and rendering the five Chaturaji pieces (`raja`, `gaja`, `ashva`, `nauka`, `padati`) across four Atelier finishes and four army treatments into packed transparent PNG sprite atlases + UV manifests.
- **Constraints**:
  - **Do not** add `three` / Three.js as a runtime dependency for piece rendering.
  - Retain the pure-TypeScript procedural 3D renderer (`src/utils/miniatureRenderer.ts`) as an instant synchronous fallback during atlas loading or unsupported sizes.
  - Preserve **Material Finish**, **Controller Ownership** (`controlledBy`), and **Original Army Identity** (`piece.color`) as three independent visual properties (with runtime overlays for origin collars, controller plinth rings, and 4-way Padati direction chevrons aligned to `piece.color`).
  - Measure and bound total renderer memory across decoded atlas images, cached sprite slices, offscreen canvases, Konva layer backing stores, and peak Atelier skin switching—not just the `16 MiB` RGBA slice cap.

## DEC-03: Authoritative Chaturaji Engine & `RULES.md` Discrepancy Preservation
- **Decision**: `packages/engine/` remains the sole source of truth for game legality, scoring, placements (`player.placement`), Elo deltas, and canonical `keccak256` transcript hashing.
- **Known Spec Discrepancy Preserved**: `RULES.md` Section 2 describes `a1=Gaja, c1=Nauka`, while Section 4.1 defines promotion on `1st & 8th` corner files to `Nauka` and `3rd & 6th` files to `Gaja`. `packages/engine/src/board.ts` implements `a1=Nauka, b1=Ashva, c1=Gaja, d1=Raja` (matching Section 4.1). Neither agent may alter board setup rules without explicit owner confirmation.

## DEC-04: 4-Layer Konva Presentation & Authoritative Hit-Testing
- **Decision**: Preserve the strictly 4-layer Konva `<Board>` stage (`Board.tsx`):
  1. Static/cached plinth & corner bastions (`listening={false}`)
  2. 8×8 grid, Sinhasana thrones, warm champagne last-move tint, beacons, and **one sole transparent square-coordinate hit `<Rect>`**
  3. Piece sprites (`listening={false}`)
  4. Pooled ripples & particles (`listening={false}`, 48-slot ring buffer, `prefersReducedMotion()`)
- **Color Rule**: Blue (`#2F86EB`) is reserved strictly for the Blue Army (`0` instances of `#6E9CCB` or `#38BDF8`). Generic effects use warm champagne/amber/gold or jade emerald.

## DEC-05: Versioned Transcript Integrity & Honest Verification Terminology
- **Decision**: Any `keccak256` hash displayed without running verification must be labeled strictly as a **match transcript hash** or **verification reference**. Only describe a transcript as **verified** after deterministic recomputation matches the stored hash (`computeTranscriptHash(state) === state.transcriptHash`). Future backend work (`P-04`) must store a versioned canonical transcript payload specification and separate verification state cleanly.

## DEC-06: Design System & Anti-Slop Rules
- **Decision**: All frontend UI uses the warm obsidian/sandstone/gold token suite defined in `DESIGN_SYSTEM.md` and `src/index.css`, `tabular-nums` on timers/scores/ratings, `>= 44px` mobile touch targets, `<= 15%` mobile sticky surface height, zero unnecessary pill badges, and zero thick left accent borders.
