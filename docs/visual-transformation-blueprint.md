# Pasa — Production Visual Transformation, Miniature Pipeline & Full-App Blueprint

This revised plan defines the end-to-end commercial visual transformation across **every screen and state** of Pasa—incorporating the mandatory engineering, miniature-asset, colour-discipline, authoritative-rule, repository-integration, and verification amendments.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> **Mandatory Amendments Applied**:
> 1. **Presentation Stack (4 Konva Layers + 2 DOM Layers)**: Replaced the earlier 6-Konva-layer wording with a strictly minimized **4 Konva layers + 2 DOM layers** architecture (plus the compact single-layer Pashaka stage when playing Classic mode).
> 2. **Dimensional Miniature Pipeline**: Replaced SVG discs/single-path tokens with **5 master 2.5D sculptural piece designs** rendered via a unified HiDPI transparent-sprite & DOM-preview pipeline cleanly separating **Material Finish**, **Current Controller Ownership**, and **Origin Identity**, with explicit cache memory budgeting.
> 3. **Blue Strictly Reserved**: Eliminated the existing `#6E9CCB` last-move blue tile tint and `#38BDF8` sky-blue flourish ripples across board overlays and Atelier previews—replacing last-move highlights with a neutral warm parchment glow and flourishes with jade/amber-gold luminescence.
> 4. **Zero-Text / Zero-Board Environmental Art**: Generated plates supply courtyard atmosphere and sculptural trophy art only—containing **no** embedded text, logos, playable squares, coordinates, or miniature pieces.
> 5. **Verified Integrations & Honest Dependencies**: Audited every endpoint, Supabase migration/RPC, WebSocket packet, Razorpay route, and `PasaEscrow` contract method in the codebase so zero endpoints or backend behaviors are fabricated.

---

## 1. Repository & Product Integration Audit (Verified Ground Truth)

Every UI flow binds exclusively to verified contracts currently implemented in the repository:

1. **Authoritative Rules & Match Core (`@pasa/engine` + `PasaRoomCore`)**:
   - **WebSocket Contract (`/ws/room/:roomCode`)**: Supports `JOIN` (`playerId`, `username`, `elo`, `preferredSeat`, `loadout`), `ROLL`, `MOVE` (`from`, `to`, `promotion`), `PASS`, `CHAT`, `FILL_BOTS`, and `PING`. Receives `SEAT_ASSIGNED`, `HYDRATE`, `STATE_UPDATE` (including projected clocks, `forfeitedSeats`, and `timedOutSeat`), `CHAT`, `SEAT_DISCONNECTED` (45s grace window), and `ERROR`.
   - **Anti-Collusion Privacy**: During live ranked `4p_rapid`, the server masks participant names (`Seat 1..4`), suppresses equipped loadouts, and disables public table chat until `phase === 'finished'`.
2. **REST Endpoints & Leaderboard**:
   - **Matchmaking & Rooms**: `POST /api/rooms`, `GET /api/rooms/:code`, `GET /api/matchmaker/status`, `POST /api/matchmaker/enqueue`, `POST /api/matchmaker/dequeue`.
   - **Leaderboards & Finished Match Lookup**: `GET /api/leaderboard?ladder=...` (`classic_dice_2v2`, `classic_dice_ffa`, `sabha_2v2`, `sabha_ffa`) backed by Supabase `ratings` with local mirror fallback; `GET /api/matches/:id` reading finished match snapshots.
3. **Pasa Atelier & Payments (`Supabase` + `Razorpay` + `Base USDC`)**:
   - **Catalog & Inventory**: `GET /api/store/catalog`, `GET /api/store/inventory` (Bearer auth), `POST /api/store/create-order` (`razorpay` | `base_usdc`), `POST /api/webhooks/razorpay` (raw buffer HMAC verification), `POST /api/webhooks/crypto`.
   - **Equip Security**: Authenticated loadout mutations strictly invoke the security-definer `equip_cosmetic(p_cosmetic_id)` Supabase RPC (bundle-aware for flourish + sound pack pairs); direct updates on `users` are policy-blocked from altering `equipped_loadout`.
4. **Sabha Arena Tournaments (`Base` + `wagmi` + `PasaEscrow`)**:
   - **Endpoints**: `GET /api/tournaments`, `GET /api/tournaments/:id`, `POST /api/tournaments/register`, `POST /api/tournaments/:id/launch-round`, `POST /api/tournaments/register-cup`, `POST /api/tournaments/attest`, `POST /api/tournaments/confirm-claim`.
   - **On-Chain Contract (`PasaEscrow`)**: Uses verified `wagmi` (`Base` / `Base Sepolia` with Coinbase Smart Wallet + injected connectors), ERC-20 `approve`, `createCup(cupId, totalPrize, expiryTimestamp, payoutBps, isPlatformSponsored)`, `claimPrize(cupId, slotIndex, winners, finalTranscriptHash, oracleSignature)`, `refundSponsor`, `getCup`, and `slotClaimed`.

> [!NOTE]
> **Explicit Backend Dependency — Persistent Account & Cross-Device Match History**:
> Player identity currently resides in ephemeral browser session storage (`LocalPlayerIdentity`), and `/api/matches/:id` looks up individual finished matches by ID rather than querying a player's full server history (`GET /api/matches?playerId=...` does not yet exist; cross-device account login is scheduled after core app completion). Accordingly, the new **Commander Profile & Match History** drawer will manage session profile preferences and verify real finished matches from `/api/matches/:id` for match IDs completed on this device—explicitly labeling cross-device account history as a pending backend authentication/query dependency rather than inventing fake records or unimplemented endpoints.

---

## 2. Rendering Architecture (6-Part Stack: 4 Konva Layers + 2 DOM Layers)

To guarantee exact 8×8 pointer fidelity, crisp 2.5D tabletop depth, and minimal GPU canvas memory across desktop and mobile devices, the board viewport uses a **6-part presentation stack** consisting of **2 DOM layers** and **4 justified Konva layers**:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                6-PART PRESENTATION STACK (4 KONVA + 2 DOM LAYERS)            │
├─────────────────────────────┬────────────────────────────────────────────────┤
│ DOM Layer 1                 │ Full-bleed atmospheric backdrop artwork        │
│ Environmental Backdrop      │ (`pointer-events: none`) framing the arena     │
│ (Non-Interactive DOM)       │ with warm directional lighting & vignette      │
├─────────────────────────────┼────────────────────────────────────────────────┤
│ Konva Layer 1               │ Courtyard surround, carved limestone ledge,    │
│ Courtyard Frame Layer       │ brass corner studs, & rotated 4-seat corner    │
│ (`listening: false`, cached)│ bastions. Redraws only on resize/theme/rotate. │
├─────────────────────────────┼────────────────────────────────────────────────┤
│ Konva Layer 2               │ Exact 8×8 Ashtapada squares, bevel grooves,    │
│ Grid & Tactical Overlays    │ recessed Sinhasana thrones, neutral warm       │
│ (`listening: true` on tiles │ last-move glow, legal/capture overlays & coords│
│  `false` on overlays)       │ Redraws only on selection/last-move/turn state │
├─────────────────────────────┼────────────────────────────────────────────────┤
│ Konva Layer 3               │ Cached HiDPI 2.5D miniature sprites & Padati   │
│ Sculpted Miniatures Layer   │ march chevrons with grounded contact shadows.  │
│ (Sprite-cached `<Image>`)   │ Redraws only when board pieces move/change.    │
├─────────────────────────────┼────────────────────────────────────────────────┤
│ Konva Layer 4               │ Transient 60fps animations: `BackEaseOut`      │
│ Transient Gameplay FX       │ impact rings, pooled capture burst particles,  │
│ (`listening: false`)        │ & floating `+N` event popups without dirtying  │
│                             │ lower static/piece layers.                     │
├─────────────────────────────┼────────────────────────────────────────────────┤
│ DOM Layer 2                 │ Corner Commander Plaques, 2v2 Alliance Tug Bar,│
│ Interactive 2D Game HUD     │ Pashaka Throw Stage, Sabha Turn Deck, Waiting  │
│ (Interactive DOM Overlay)   │ Room Staging, Victory Podium & Drawers.        │
└─────────────────────────────┴────────────────────────────────────────────────┘
```

- **Total Canvas Overhead Audit**: During `classic_dice` play (or Atelier live preview), total active Konva stages = Main Ashtapada Stage (`4` layers) + compact `268×96` **Pashaka Throw Stage** (`1` layer) = `5` total canvases (`4` in `sabha_diceless`), keeping compositor memory minimal on mobile Safari/Chrome.
- **Unified Transform Guarantee**: A single `rotationSteps` transformation governs Corner Bastions (Konva Layer 1), 8×8 Squares & Sinhasana markers (Konva Layer 2), Sculpted Piece positions & Padati march vectors (Konva Layer 3), FX particle origins (Konva Layer 4), and inverse pointer-to-square coordinate resolution (`fromDisplayCoords`).

---

## 3. Dimensional Miniature Pipeline & Colour Consistency

### A. 5 Master Sculptures with 3-Axis Visual Separation
Instead of flat SVG discs or `.jpg` cutouts with halo fringes, a centralized **HiDPI Sculptural Miniature Synthesizer** generates consistent `28°` front-three-quarter elevated miniature sprites on transparent backgrounds—serving both Konva (`<KonvaImage>` sprites) and DOM previews (`MiniaturePreview` used in Lobby, Atelier, Academy, Rules, and Podium):

1. **Five Master Sculptural Silhouettes** (strict height hierarchy `Padati` < `Nauka` < `Ashva` ≈ `Gaja` < `Raja`):
   - **Raja**: Stepped circular royal stone plinth, fluted column body, arched pavilion sanctum, tiered lotus Chhatri dome, and carved spire finial.
   - **Gaja**: Rounded war-saddle torso, sculpted elephant head with curved ivory tusks & raised trunk, armored ear plates, and crenellated royal howdah turret.
   - **Ashva**: Broad sculpted equine chest, arched neck with tiered mane crest ridges, bridle plate, and chiseled muzzle highlight.
   - **Nauka**: Layered curved teak river-galley hull with stepped stern/prow lotus finials, central rigging mast, and two volumetric billowed lateen sails catching upper-left light.
   - **Padati**: Compact armored sentinel wearing crested helm, pointed dhal shield boss facing forward, and external directional march chevron.
2. **Three Independent Visual Properties**:
   - **1. Material Finish (Atelier Skin)**: Applies distinct surface shaders, specular sharpness, edge trim, and texture relief across `Traditional Carved Enamel`, `Matte Obsidian & Gold-Leaf`, `Ganga Sun-Baked Terracotta`, and `Tactical War-Room Alloy`.
   - **2. Current Ownership (Controlling Army)**: Drives the primary armor/mantle pigment, outer cylindrical plinth bevel, top-rim highlight, and seat emblem.
   - **3. Origin Identity (Original Army)**: Drives an unmistakable contrasting **inner pedestal origin collar + shoulder crest gem** (plus canonical Padati march vector & promotion axis) whenever `controlledBy !== color`, ensuring transferred and promoted pieces never lose origin clarity.
3. **Cache & Memory Instrumentation**:
   - Sprites are rasterized once per unique `(materialFinish, pieceType, controllerColor, originColor, pawnAngleDeg, bucketedTilePx, dormantState)` key into a bounded texture cache tracking active sprite count and exact RGBA byte allocation (`width * height * 4`), capped and LRU-pruned cleanly across skin switches.

### B. Strict Colour & Non-Colour Redundancy Rules
- **Blue Reserved Exclusively for Blue Army**: `#2F86EB` and related blues are strictly forbidden outside Blue Army pieces, corner bastion, scoreboard badge, and plaques.
- **Last-Move Highlight**: Replace `#6E9CCB` blue square shading with a **neutral warm sandstone/champagne highlight** (`rgba(235, 206, 148, 0.34)` destination / `rgba(218, 188, 134, 0.20)` origin with warm amber hairline) that complements all 4 board themes without suggesting Blue Army.
- **Flourish & Water Accents**: Replace `#38BDF8` sky-blue capture rings in `FLOURISH_PALETTES` and Atelier specimens with luminous **jade-emerald & antique gold-pearl ripples**; environmental key art keeps stone channels muted umber/slate-jade.
- **Colour-Independent Identification**: Every seat retains a unique **Commander Crest motif**, seat label (`Red`/`Blue`/`Yellow`/`Green`), directional Padati chevron, and corner seat placement.

---

## 4. Visual Asset Constraints (`5` Key-Art Plates, Zero Text/Pieces/Squares)

Generated in **one single parallel batch** of `5` assets (`lobby_sabha_diorama`, `courtyard_arena_surround`, `victory_fanfare_stage`, `academy_chaturaji_mural`, `sabha_cup_emblem`) with **strict negative constraints**:

- **Prohibited in Key Art**: Zero embedded interface text, zero letters/numbers, zero fabricated logos, zero coordinate labels, zero 8×8 playable grid squares, and zero chess/pasa pieces.
- **Purpose**: Provide painterly atmospheric worlds, sculpted sandstone/teak architecture, twilight celebratory sky, heritage framing, and the Sabha Championship Cup trophy—while **all** playable squares, coordinate labels, Pashaka sticks, miniature pieces, cards, and ribbons are rendered programmatically in Konva and DOM with full interactive fidelity.

---

## 5. Authoritative Gameplay Fidelity & Complete Screen Coverage

Every mechanic from `@pasa/engine` is explicitly surfaced without presentation-layer rule recalculation:

- **Dormant Padati & Auto-Promotion**: Dormant pawns display a warm brass stasis ring + clear status indicator in Chronicle/HUD explaining which origin officer slot is full; FIFO auto-promotion on officer capture/Vrihannauka plays distinct chime + callout.
- **Promoted-Piece & Conquered Origin Tracking**: Conquered Padatis advance/promote strictly along `piece.color` while preserving `controlledBy` visually on the outer plinth & armor and `piece.color` on the origin collar.
- **Forced-Pass & Timeout / Forfeit Distinctions**: `Pass Turn` unlocks only when `canPassTurn(state)` is true after a roll; HUD & Victory Podium distinctly explain `timeout_random` (30s blitz strike 1/2), `timeout_forfeit` (strike 2/2), `clock_flag` (5+3 clock expiry), and `disconnect_forfeit` (after the 45s grace countdown shown on plaques).
- **4P Elimination, Transfers, Tiebreakers & Endings**: Clearly distinguishes army transfer to surviving teammate (`2v2_alliance`), transfer to captor (`4p_rapid` FFA), immediate `team_victory`, `chaturaji_sweep` (+10 bonus strictly in `4p_rapid` on 3rd Raja capture), `vrihannauka` (+2 per hostile 2×2 boat sparing allies), one-time `sinhasana` throne claims (+3 pts + controller seal on throne square), `full_cycle_pass`, and `stagnation_40_ply` (live `/40` ply counter + FFA tiebreak display mirroring `player.placement` verbatim).

### Complete 11-Screen & State Architecture

| # | Screen / State | Core Experience & Interactive Handlers |
| :- | :--- | :--- |
| **1** | **Main Lobby (`HeroLobbyStage`)** | Full-bleed `lobby_sabha_diorama` stage centering a live interactive 2.5D preview board & sculpted Pashaka resting on an open courtyard plinth. Periphery anchors: Top-left **Commander Profile Badge**; Top-right **Sabha Arena**, **Rankings**, **Atelier**, **Rules**, **Academy**, **Settings**; Bottom-left **Mode Selector Pod**; Bottom-right oversized gold **`Play Match` (`data-start="true"`)** + **`Ranked Queue`** + **`Private Room`**. |
| **2** | **Mode Selection** | Distinct sculpted cards comparing **Classic Pashaka** (2–5 roll parity, Raja Override, Forced Pass) vs. **Sabha Diceless** (pure calculation, escrow cup eligible), plus segmented toggles for **2v2 Alliance / 4P Rapid** and **Fischer 5+3 / Blitz 30s**. |
| **3** | **Matchmaking & Waiting Deck** | **Queue Radar Banner** displays live queue counts (`/api/matchmaker/status`), selected ladder, and `Cancel Queue` (`/api/matchmaker/dequeue`). Unfilled rooms (`!allAssigned`) render a **Waiting Table Deck** showing seated vs open corner sockets, copyable room code, and **`Fill Remaining Seats with Bots`**. |
| **4** | **Active Gameplay** | 4-layer Konva courtyard board with rotated corner bastions, 4 **CornerPlayerPlaques** (crest, points, rank, semantic clocks, grace timer), 2v2 Alliance tug bar, tactile Pashaka tray / Sabha strip, Event Callout banner, Chronicle + Comms tabs, Orientation flip, Sound mute, Rules drawer, and Replay scrub controls. |
| **5** | **Victory & Defeat Podium** | Full-screen showcase over `victory_fanfare_stage` with celebratory winged ribbon (**`VICTORY` / `DEFEAT` / `ALLIANCE VICTORY`**), confetti burst, audio fanfare, **4 ranked Commander Cards** showing authoritative placement, capture/bonus pts, Rajas captured, survival/forfeit badge, and **Achievement Emblems** (`Chaturaji`, `Sinhasana`, `Vrihannauka`, `Raja Slayer`), `keccak256` transcript proof, `Inspect Replay`, and `Back to Lobby` (`data-start="true"`). |
| **6** | **Player Profile & Match History** | Slide-over **Commander Drawer** (`Profile`, `History`, `Settings` tabs): Crest frame selector, Callsign editor, session Elo & summary stats, verified local session match history inspecting `/api/matches/:id`, and transparent notice noting cross-device Supabase history awaits account authentication. |
| **7** | **Rankings & Leaderboards** | Slide-over **Hall of Senapatis Drawer**: Live `/api/leaderboard?ladder=...` across all 4 ladders, top-3 podium showcase, `tabular-nums` standings table, self-row marker, and loading/error handling. |
| **8** | **Pasa Atelier & Collectibles** | Interactive live 2.5D board & Pashaka tester using shared `<MiniaturePreview />` sprites (same camera/lighting/material finish as live board), dual INR/Base USDC checkout (`/api/store/create-order` + Razorpay / Base USDC), and `equip_cosmetic` RPC binding. |
| **9** | **Sabha Arena Tournaments** | Cup directory & featured `sabha_cup_emblem` showcase, knockout bracket tree (`Join / Spectate` match rooms), Free-Entry registration, Base Smart Wallet connect, `PasaEscrow.claimPrize` winner claim celebration, and Sponsored Cup funding modal. |
| **10** | **Academy & Rules** | Stage 1 heritage showcase (`academy_chaturaji_mural` backdrop + interactive 5-Division `<MiniaturePreview />` inspector); Stage 2 three guided drills on the courtyard board; persistent `Skip to Lobby`; clean Rules specification drawer with zero version tags. |
| **11** | **Settings & Network Recovery** | Audio mute/sound-pack preview, default Board Orientation preference, Wallet connect/disconnect, re-open Academy, Reset Session, stylized Table Loading card, non-blocking 45s Reconnect Banner, and dismissible error toasts. |

---

## 6. Verification, Test Expansion & Benchmarks

1. **Automated Vitest Rule & UI-Logic Coverage**:
   - Extend engine + frontend tests to explicitly assert:
     - **Special-Piece Interactions**: `nauka` 2-square diagonal leap over blockers, `gaja` orthogonal blocking, `ashva` leap, `raja` attacked-square prohibition & die-roll override.
     - **Promotion & Dormant Transitions**: Symmetric edge mapping, conquered Padati promotion along `piece.color` vector preserving `controlledBy`, dormant stasis when origin officer is alive, and FIFO auto-promotion on officer capture/Vrihannauka.
     - **Alliance Victory & FFA Ranking/Tiebreakers**: 2v2 teammate army transfer & dual-Raja end vs FFA tiebreak precedence (surviving > eliminated -> points -> `eliminatedAtPly` -> turn order).
     - **Chaturaji, Vrihannauka & Sinhasana**: `chaturaji` 3-Raja sweep +10 bonus strictly in `4p_rapid` (blocked in `2v2_alliance`), `vrihannauka` 2×2 allied immunity & hostile sweep, `sinhasana` one-time claim enforcement.
     - **Special-Mechanic Visual Triggers & Coordinate Accuracy**: `deriveFloatingPopupForMove`, `deriveLatestEventCallout`, `matchAnalytics` achievement extraction, and full 4-orientation `toDisplayCoords`/`fromDisplayCoords`/corner bastion/Padati chevron round-trips.
     - **Miniature Cache & Memory Benchmark**: Benchmark measuring sprite synthesis time and RGBA cache byte footprint across all 5 piece types × 4 armies × 4 material finishes to ensure bounded memory before large variant expansion.
2. **Real-App Verification (`compile_applet` + `lint_applet` + Live Server + Chromium E2E)**:
   - Execute real matches (Classic & Sabha) through live WebSocket server, verify `/api/rooms`, `/api/matchmaker/*`, `/api/leaderboard`, `/api/store/catalog`, `/api/tournaments`, and inspect Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`) Playwright screenshots and console/layout health (`0` console errors, `0` horizontal overflow).
