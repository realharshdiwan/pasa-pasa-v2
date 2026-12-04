# Pasa — Browser-Agent Environment Transition & Handoff Report

- **Handoff Branch**: `handoff/browser-agent` (created from `continuation/visual-transformation`, base commit `7ceae41`)
- **Generated On**: `2026-12-04`
- **Target Next Environment**: Local macOS / system coding environment

---

## 1. Purpose & Scope of This Transition

Development is moving from the browser-based AI Studio container to a local macOS/system environment where native tooling (Blender CLI, Supabase CLI / PostgreSQL, Foundry `forge`, and full terminal workflows) can be installed and executed directly.

This document records the exact verified state of the repository at handoff, separates work done by the previous coding agent from work done in this session, inventories modified/created/untouched files and assets, and lists every verified check alongside unverified external dependencies.

---

## 2. Git Lineage & Agent Attribution

| Commit / Stage | Author / Origin | Summary of Scope |
| :--- | :--- | :--- |
| `e3427d9`, `ae92db0` | Original repo (`realharshdiwan/PASA-PASA`) | Initial Pasa monorepo: authoritative `@pasa/engine`, `server.ts`, `workers/game-server`, `api/*`, `contracts/src/PasaEscrow.sol`, `supabase/migrations/001..003`, SVG piece sets, base React + Konva SPA. |
| `7ceae41` (`main` HEAD at clone) | Previous coding agent session | First-pass dark visual theme (`DESIGN_SYSTEM.md`, `src/index.css`), `src/components/game-ui/*` (`GameSlab`, `GameButton`, `CommanderCrest`, `CornerPlayerPlaque`, `GameBrandMark`, `TacticalBannerOverlay`), `SabhaTurnBanner.tsx`, `boardEffects.ts` (+3 tests), `gameEvents.ts` (+3 tests), initial Lobby/OnlineGame/Board/PieceToken refactors. Left unfinished flat-disc tokens in `PieceToken.tsx`, legacy `#6E9CCB`/`#38BDF8` blue tints, partial screens (`AtelierStore`, `OnboardingAcademy`, `RulesDrawer`, `Tournaments`), and unexpanded engine tests. |
| Commit on `handoff/browser-agent` | This browser-agent session | Added `docs/` specifications, 5 ambient architectural key-art JPEGs, genuine 3D procedural miniature mesh + Blinn-Phong sprite pipeline (`miniatureMesh.ts`, `miniatureRenderer.ts`, `MiniaturePreview.tsx`), 4-layer Konva board refactor + sole hit-test grid + 4-way Padati orientation + pooled FX (`Board.tsx`, `PieceToken.tsx`, `boardRotation.ts`, `particlePool.ts`), `matchVerification.ts`, `CommanderDrawer.tsx`, `RankingsDrawer.tsx`, expanded rule/roomCore/rotation/renderer/verification tests (`49/49` passing), and responsive layout/header fixes verified across `1440×900`, `768×1024`, and `390×844`. |

---

## 3. Current Implementation Status

### 3.1 Implemented & Verified in This Environment

1. **Authoritative Rules & Expanded Test Coverage**
   - Preserved `packages/engine/src/` gameplay mechanics untouched (`piece.color` origin army identity vs `controlledBy` current controller, file-based piece-pool & dormant Padati promotion, Sinhasana, Vrihannauka, Chaturaji 3-Raja Sweep, 4-ladder Elo math, keccak256 transcript hashing).
   - Expanded `packages/engine/src/engine.test.ts` (`17` tests), `src/utils/boardRotation.test.ts` (`5` tests), `workers/game-server/src/roomCore.test.ts` (`4` tests), `src/utils/miniatureRenderer.test.ts` (`3` tests), and `src/utils/matchVerification.test.ts` (`2` tests).
   - Explicitly tests Nauka's 32-square color restriction, Padati march/diagonal capture & transferred origin promotion edge, no en passant, `2=Nauka / 3=Ashva / 4=Gaja / 5=Padati`, Raja override, zero voluntary passing, full-cycle forced-pass termination, 40-consecutive-ply stagnation termination, cryptographic server dice variance, and 64-square 4-orientation pointer round-trips.

2. **3D Miniature Pipeline & 4-Layer Konva Board (`listening: false` Discipline)**
   - `src/utils/miniatureMesh.ts`: Procedural 3D triangle meshes for all five pieces (`raja`, `gaja`, `ashva`, `nauka`, `padati`) with separate surface groups (`plinth`, `originCollar`, `armorTrim`, `ivory`, `crest`, `body`).
   - `src/utils/miniatureRenderer.ts`: Orthographic `28°` pitch / `-12°` yaw projection, Blinn-Phong key/fill/rim shading + base ambient occlusion, four Atelier material profiles (`traditional_carved`, `gilded_royal`, `ganga_terracotta`, `minimal_war_room`), independent controller ownership vs origin identity pigments, `{64, 96, 128, 160}` px buckets, and bounded LRU cache (`160` entries / `16 MiB` RGBA cap).
   - `src/components/Board.tsx`: Strictly 4 Konva `<Layer>` instances:
     1. Plinth border, brass studs, rotated 4-seat corner bastions (`listening={false}`, `layer.cache()`).
     2. 8×8 Ashtapada squares, bevels, wood/sandstone textures, Sinhasana thrones, warm champagne last-move tint (`rgba(235,206,148,0.34)` / `rgba(218,188,134,0.20)`), legal-move beacons/crosshairs, coordinates, and **one sole interactive transparent hit `<Rect>`** invoking `pointerToBoardCoords`.
     3. Cached `<PieceToken>` sprites (`listening={false}`).
     4. Pooled capture/Sinhasana/Vrihannauka ripples & 48-slot zero-allocation `ParticlePool` (`listening={false}`, `prefersReducedMotion()` aware).
   - Blue `#2F86EB` reserved strictly for the Blue army (`0` matches for `#6E9CCB` or `#38BDF8` across `src/`, `packages/`, `workers/`).

3. **Full-App Screen Transformation & Transcript Verification**
   - `src/components/Lobby.tsx`: Full-bleed courtyard diorama backdrop (`lobby_sabha_diorama_1796399860150.jpg`), top-left Commander badge, single-row desktop nav (`Sabha Arena`, `Rankings`, `Atelier`, `Rules`, `Academy`, `Settings`, `Mute`), `410px` live centerpiece `<Board>` + material swatches, Mode Selector pod, Action Launch pod, live Queue Radar (`GET /api/matchmaker/status`, `POST /api/matchmaker/dequeue`), and sticky mobile dock (`<= 15%` mobile height).
   - `src/components/OnlineGame.tsx`: Architectural backdrop (`courtyard_arena_surround_1796399861351.jpg`), Waiting Table Deck (`!allAssigned`) with 4-corner seat status + copy code + `Fill Remaining Seats with Bots`, responsive sticky header (`44px` mobile touch targets, fixed `< 640px` / `768px` alignment), move replay viewer, and Victory & Defeat Podium (`victory_fanfare_stage_1796399862264.jpg`, authoritative `player.placement`, `deriveSeatAchievements`, and active `Verify Transcript` control running `computeTranscriptHash`).
   - `src/components/CommanderDrawer.tsx` & `src/components/RankingsDrawer.tsx`: Profile (callsign editor, crest selector, local summary), History (local session index verified against `GET /api/matches/:id`), Settings (audio pack, orientation, Base wallet, Academy relaunch, clear local history), and 4-ladder Hall of Senapatis querying `GET /api/leaderboard`.
   - `src/components/AtelierStore.tsx`, `src/components/Tournaments.tsx`, `src/components/OnboardingAcademy.tsx`, `src/components/RulesDrawer.tsx`: Upgraded to `<MiniaturePreview />`, heritage art assets (`sabha_cup_emblem_1796399862359.jpg`, `academy_chaturaji_mural_1796399863661.jpg`), and `>= 44px` mobile controls.

---

### 3.2 Incomplete, Unstarted, or Pending Next-Phase Items

1. **Blender Offline 3D Asset & Sprite Atlas Pipeline (Not Started — No Blender in Browser Sandbox)**
   - The user requested migrating the piece visuals to offline headless **Blender** master sculptures baked into packed transparent PNG sprite atlases with full memory accounting (decoded atlas memory + cached slices + Konva backing stores).
   - `blender` was **not installed** in the browser container, so no Blender `.blend` / `.py` bake scripts or PNG sprite atlases exist yet. Current rendering relies on the pure-TypeScript 3D procedural rasterizer in `src/utils/miniatureRenderer.ts`, which was explicitly requested to remain intact as a fallback.

2. **Persistent Supabase Auth, Cross-Device Profiles & Match History (Not Implemented Yet)**
   - Client identity currently uses `sessionStorage` (`pasa_player_identity_v2` in `src/lib/supabase.ts`) plus `localStorage` match summaries (`pasa_local_match_history_v1` in `src/utils/matchVerification.ts`).
   - No Supabase Auth UI (Email/Password, Magic Link, OAuth), `/api/profile`, `GET /api/matches?playerId=...`, signed guest-receipt claiming, wallet signature verification (`personal_sign` / EIP-191), or migration `004_*` exist yet.
   - `CommanderDrawer.tsx` explicitly surfaces this as a pending backend dependency.

3. **Minor Residual UI / Cleanup Items**
   - `src/components/SabhaTurnBanner.tsx` (from commit `7ceae41`) was left untouched: it renders a narrow vertical color bar (`w-2 h-9`) beside the active seat name and uses legacy `SCULPTED_TRADITIONAL_SET` SVG paths for the 5-division mini strip rather than `<MiniaturePreview />`.
   - `public/assets/aistudio/` still contains earlier prompt/reference markdown/PNG dumps committed in `e3427d9` / `7ceae41` plus two unmerged docs (`implementation_plan_81fb6b5f.md`, `pasa-agent-handoff_fc958972.md`) alongside canonical `docs/`. Left undeleted per preservation instructions.
   - Vite production build emits a chunk-size warning (`dist/assets/index-*.js ~1.53 MB` raw / `~443 kB` gzip) because Konva, wagmi/viem, and views are bundled eagerly without `React.lazy` route splitting.

---

### 3.3 Known Discrepancies & Caveats

1. **`RULES.md` Section 2 vs Section 4.1 Mismatch (Unresolved Spec Ambiguity)**
   - `RULES.md` Section 2 states initial corner placement as `a1=Gaja, b1=Ashva, c1=Nauka, d1=Raja`.
   - `RULES.md` Section 4.1 maps corner promotion files (`1st & 8th` files, e.g. `a/h`) to `Nauka (+2)` and bishop-files (`3rd & 6th`, e.g. `c/f`) to `Gaja (+4)`.
   - `packages/engine/src/board.ts` implements `a1=Nauka, b1=Ashva, c1=Gaja, d1=Raja` (consistent with Section 4.1). Left unchanged per instruction; do not alter without owner sign-off.
2. **Missing `supercell.design.md`**: Referenced in `docs/agent-handoff.md` and prompts, but never present in the source repository or user attachments.
3. **Guest Foreign-Key Trap in `workers/game-server/src/supabaseSync.ts`**: When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, `syncMatchToSupabase` writes `winner_user_id` (`references public.users(id)`) and upserts `public.ratings` (`references public.users(id)`). Unauthenticated guest UUIDs (not present in `auth.users` / `public.users`) will fail FK constraints in PostgreSQL until transactional guest/auth separation & migration `004` are implemented.
4. **End-of-Match Victory Podium E2E Live Trigger**: `OnlineGame.tsx` victory podium UI compiles cleanly and `matchVerification.ts` passes unit tests, though an end-to-end full 4-player match through browser click-to-elimination was not simulated in Playwright (Playwright verified canvas click/move propagation `a2 -> a3`).

---

## 4. Architecture, Rendering Pipeline, Backend & Design System

### 4.1 Application Architecture
- **Monorepo Layout**:
  - `packages/engine/`: Pure deterministic TypeScript Chaturaji rules engine, 4-ladder Elo calculator, scoring, and canonical `keccak256` transcript generator (built using `viem` `keccak256(toBytes(JSON.stringify(payload)))` over `matchId`, `ruleEngine`, `queueType`, `terminationReason`, `winningTeam`, `winnerSeat`, `moves[]` notation array, `finalScores`, `placements`). Note: there is no separate transcript version field yet—this should be added explicitly when implementing Amendment E.
  - `workers/game-server/`: Platform-agnostic `PasaRoomCore`, `MatchmakerCore`, `tournamentBracket`, and `supabaseSync` designed for Cloudflare Durable Objects (`GameRoomDO.ts`, `MatchmakerDO.ts`, `wrangler.toml`) AND mounted directly inside `server.ts` for Node/Express dev & standalone deployment.
  - `api/`: Vercel-compatible serverless handlers (`store/create-order`, `tournaments/*`, `webhooks/{razorpay,crypto}`, `_lib/{atelierStoreBackend,tournamentBackend}`) shared directly by `server.ts`.
  - `server.ts`: Express HTTP + WebSocket upgrade server (`/ws/room/:code`) running bots (550ms tick), 500ms timer sweeps (Fischer 5+3, Blitz 30s, 45s disconnect grace), in-memory leaderboard/match fallback when Supabase env vars are unset, and Vite middleware in dev (`npm run dev` on port `3000`).
  - `src/`: React 19 SPA with Zustand state store (`src/store/matchStore.ts`), Konva board canvas, Tailwind CSS v4 tokens (`src/index.css`), and wagmi/viem Base chain wallet integration.

### 4.2 6-Layer Presentation & 3D Rendering Stack
- **DOM Layer 1 (`z-0`, `pointer-events: none`)**: Fixed courtyard / heritage atmospheric JPEG backdrops + radial vignette scrims.
- **Konva Layers 1–4 (`src/components/Board.tsx`)**:
  - Layer 1 (`listening={false}`, `layer.cache()`): Outer carved plinth, brass studs, rotated 4-seat corner bastions.
  - Layer 2 (Grid & Interactive Surface): Non-interactive tiles/grain/Sinhasana/last-move tints/beacons/coords + one transparent `<Rect>` covering `gridSize × gridSize` computing `(row, col)` via `pointerToBoardCoords`.
  - Layer 3 (`listening={false}`): `<PieceToken>` sprites via `renderMiniatureCanvas`.
  - Layer 4 (`listening={false}`): Ripples, zero-alloc 48-particle ring buffer, score callout.
- **Separate Interactive Canvas**: `PashakaStick.tsx` renders its own Konva stage (`188×56` / `210×64`) for oblong stick throws in `classic_dice` mode and Atelier preview.
- **DOM Layer 2 (`z-10..z-30`)**: Top bar, player corner plaques (`CornerPlayerPlaque.tsx`), command deck (`SabhaTurnBanner` or Pashaka roll tray), Chronicle/Comms tabs, and modals/drawers.
- **Sprite Memory Model (`src/utils/miniatureRenderer.ts`)**: `MINIATURE_CACHE_LIMITS = { maxEntries: 160, maxBytes: 16 * 1024 * 1024 }` (tracks Canvas2D RGBA pixel cache entries; note that separate Konva layer cache canvases and decoded `<img>` plates are outside this counter and must be accounted for explicitly in future Blender atlas work).

### 4.3 Existing Backend Integrations & Security Posture
- **Supabase (`supabase/migrations/001..003`)**:
  - Tables: `users`, `ratings`, `tournaments`, `tournament_entries`, `matches`, `cosmetics_catalog`, `user_inventory`, `payment_orders`.
  - Trigger: `handle_new_auth_user()` auto-creates `public.users` + 4 `1200` Elo `ratings` rows on `auth.users` signup.
  - RPC: `equip_cosmetic(p_cosmetic_id)` (`SECURITY DEFINER`, bundle-aware in `002`) grants/validates ownership before mutating `equipped_loadout`.
  - RLS enabled across all tables. **Important audit note**: `001_competitive_schema.sql` uses an `UPDATE` RLS `with check` subquery comparing `equipped_loadout` and `seasonal_crest` rather than PostgreSQL column-level `GRANT UPDATE (...)`; incoming hardening should add column-level grants or validated profile RPCs as planned.
- **Razorpay & Base USDC**:
  - `POST /api/webhooks/razorpay` mounts `express.raw({ type: 'application/json' })` BEFORE `express.json()` for HMAC-SHA256 verification.
  - `POST /api/webhooks/crypto` verifies on-chain Base ERC-20 `Transfer` logs via RPC with replay protection (`usedRefs`).
  - **Dev Preview Fallback**: `authenticateBearerUser` in `api/_lib/atelierStoreBackend.ts` currently accepts `Bearer local:<id>` ONLY when `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are unset.
- **Base Escrow Smart Contract**: `contracts/src/PasaEscrow.sol` (free-entry sponsored USDC Sabha Cups using EIP-712 `SettleCup` oracle attestations; zero entry fee; `chk_funded_cups_diceless_only` enforces `sabha_diceless`).

### 4.4 Design System (`DESIGN_SYSTEM.md` & `src/index.css`)
- Complete semantic CSS variables (`--pasa-surface-*`, `--pasa-army-{red,blue,yellow,green}`, `--pasa-gold-*`, `--pasa-radius-*`, `--pasa-shadow-*`, `--pasa-ease-*`, focus/reduced-motion rules).
- Palette discipline: Obsidian canvas (`#16120F`), Sandstone (`#EDE2CC` / `#BFA882`), Gold CTA (`#F7C744`), Emerald (`#2EB374`), Crimson (`#D94842`), and Blue (`#2F86EB`) strictly reserved for Blue Army pieces/turn states.
- Typography: `Plus Jakarta Sans` / `Outfit` / `JetBrains Mono` loaded via Google Fonts in `index.html`, enforcing `tabular-nums` on timers, Elo ratings, points, and stagnation counters.

---

## 5. Exact Inventory: Modified, Created & Untouched Artifacts

### 5.1 Modified Tracked Files (Relative to `7ceae41`)
- `.gitignore` (added `.aistudio/` and `.playwright-cli/` exclusions)
- `DESIGN_SYSTEM.md`, `src/index.css`
- `packages/engine/src/engine.test.ts`
- `workers/game-server/src/roomCore.test.ts`
- `src/store/matchStore.ts`
- `src/utils/boardRotation.ts`, `src/utils/boardRotation.test.ts`, `src/utils/cosmetics.ts`
- `src/components/{Board,PieceToken,Lobby,OnlineGame,AtelierStore,Tournaments,OnboardingAcademy,RulesDrawer}.tsx`

### 5.2 New Files Created in This Session
- **Docs**: `docs/visual-transformation-blueprint.md`, `docs/final-amendments.md`, `docs/agent-handoff.md`, `docs/handoff/browser-agent.md`
- **Generated Key Art (`src/assets/images/`)**:
  - `lobby_sabha_diorama_1796399860150.jpg`
  - `courtyard_arena_surround_1796399861351.jpg`
  - `victory_fanfare_stage_1796399862264.jpg`
  - `academy_chaturaji_mural_1796399863661.jpg`
  - `sabha_cup_emblem_1796399862359.jpg`
- **Source Art (Existing Repo SVGs Retained)**: `src/assets/pieces/{ashva,gaja,nauka,padati,raja,ratha}.svg` (`ratha.svg` unused in Chaturaji; preserved)
- **New Source & Test Modules**:
  - `src/utils/miniatureMesh.ts`, `src/utils/miniatureRenderer.ts`, `src/utils/miniatureRenderer.test.ts`
  - `src/components/MiniaturePreview.tsx`
  - `src/utils/particlePool.ts`
  - `src/utils/matchVerification.ts`, `src/utils/matchVerification.test.ts`
  - `src/components/CommanderDrawer.tsx`, `src/components/RankingsDrawer.tsx`

### 5.3 Migrations, Env Requirements & Scripts
- **SQL Migrations (`supabase/migrations/`)**: `001_competitive_schema.sql`, `002_atelier_seed.sql`, `003_tournament_claims.sql`. (No `004_*` created yet.)
- **Environment Variables (`.env.example`)**:
  - Public (`VITE_*`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_WS_URL`, `VITE_BASE_CHAIN_ID`, `VITE_BASE_RPC_URL`, `VITE_USDC_ADDRESS`, `VITE_PASA_ESCROW_ADDRESS`.
  - Server-Only (Never expose to browser): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PLATFORM_TREASURY_ADDRESS`, `ORACLE_PRIVATE_KEY`, `INTERNAL_ORACLE_SECRET`, `PASA_ESCROW_ADDRESS`, `BASE_RPC_URL`.
- **NPM & Preflight Scripts (`package.json`, `scripts/`)**: `npm run dev` (`tsx server.ts`), `npm run start` (`tsx server.ts`), `npm run build` (`vite build`), `npm run lint` (`tsc --noEmit`), `npm test` (`vitest run`), `npx tsx scripts/verify-env.ts`.

---

## 6. Executed Checks & Honest Verification Matrix

All automated checks below were executed directly on this workspace state (`2026-12-04`):

| Check Category | Exact Command / Tool | Result | Notes & Coverage |
| :--- | :--- | :--- | :--- |
| **Unit Tests** | `npm test` (`vitest run`) | **PASS (10 files, 49/49 tests)** | Engine rules (17), board rotation (5), tournaments API (4), webhooks (5), `PasaRoomCore` (4), tournament bracket (3), miniature renderer (3), match verification (2), board effects (3), game events (3). |
| **TypeScript Lint** | `npm run lint` (`tsc --noEmit`) | **PASS (exit 0)** | Zero TypeScript errors across client, engine, server, workers, and api. |
| **Production Build** | `npm run build` (`vite build`) | **PASS (`1.19s`)** | Emits `dist/index.html` + bundles + `src/assets/images/*.jpg` (warned `index-*.js > 500 kB`). |
| **Env Preflight** | `npx tsx scripts/verify-env.ts` | **PASS w/ Warnings** | Confirms all external secrets (`SUPABASE_*`, `ORACLE_*`, `PASA_ESCROW_ADDRESS`) are currently UNSET -> local fallback mode active. |
| **Live Server HTTP & WS** | Node/tsx probe against `http://127.0.0.1:3000` | **PASS** | Verified `200` on `/api/health`, `/api/leaderboard`, `/api/store/catalog`, `/api/tournaments`, `/api/matchmaker/{enqueue,status,dequeue}`, `/api/rooms`; verified live WS `/ws/room/:code` `JOIN -> SEAT_ASSIGNED -> FILL_BOTS -> ROLL -> MOVE R:Ba1-c3 -> STATE_UPDATE`. |
| **Browser UI & Pointer E2E** | `playwright-cli` (`chromium`) at `1440×900`, `768×1024`, `390×844` | **PASS (0 console errors)** | Verified Academy, Desktop/Mobile Lobby, Rankings/Atelier/Commander drawers, Sabha Arena, Active Match (`?autostart=1`), live canvas pointer square click/move (`a2 -> a3`), zero horizontal overflow (`scrollWidth === innerWidth`). |
| **Local Blender Sculpt/Bake** | `which blender` | **NOT VERIFIED / NOT INSTALLED** | `blender` binary unavailable in browser container. Must be set up and run locally on macOS. |
| **Live Supabase / Cloud DB & Auth** | `env` inspection | **NOT VERIFIED / UNSET** | Migrations `001..003` not applied to live DB from this container; `004` not written; no real Auth session, guest claim, or cloud RLS round-trip tested. |
| **Foundry Contract Tests** | `forge test` | **NOT EXECUTED** | `forge` / Foundry not invoked in this container; `contracts/test/PasaEscrow.t.sol` untested here. |
| **Live Razorpay / Base Mainnet** | N/A | **NOT VERIFIED** | External payment/RPC credentials unset; webhooks tested only with unit mocks (`api/webhooks/webhooks.test.ts`). |

---

## 7. Recommended First Steps on Local macOS Machine

1. **Checkout & Install Dependencies**:
   ```bash
   git fetch origin
   git checkout handoff/browser-agent
   bun install   # or npm install
   ```
2. **Verify Baseline Locally**:
   ```bash
   npm test && npm run lint && npm run build
   ```
3. **Inspect Latest Commit & Pending Security/Architecture Requirements**:
   - Inspect `docs/visual-transformation-blueprint.md`, `docs/final-amendments.md`, and `supabase/migrations/001..003` before creating migration `004` (enforce column-level SQL `GRANT`s or RPCs for profile/preferences edits, normalized `match_participants` index, atomic/transactional completion & guest claiming via server-issued signed guest receipts, and server WS JWT verification).
   - Install **Blender** on macOS and build reproducible headless `.py` modeling/rendering/atlas-packing scripts outputting multi-resolution alpha-matted PNG sheets (`{64, 96, 128, 160}` px) + UV manifests into Konva while retaining `src/utils/miniatureRenderer.ts` as synchronous fallback and measuring total GPU/CPU backing-store memory.
   - Install **Foundry** (`forge test -vv --root contracts`) and connect dev **Supabase CLI / project credentials** in `.env` (never committed) to verify real end-to-end Auth, RLS, guest-claim, and match-history round-trips before claiming cloud persistence.
