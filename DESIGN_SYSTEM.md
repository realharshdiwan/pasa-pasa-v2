# Pasa — Visual & Interaction Design System (Production)

> **Product:** Pasa (`पासा`) — Four-Player Chaturaji Strategy Game  
> **Visual Direction:** Royal Sabha Arena (2.5D Sculpted Courtyard Tabletop & Tactile Beveled Game Chrome)  
> **Rules Authority:** `RULES.md` (single source of truth for gameplay, legal moves, scoring, promotions, elimination, and timing)

---

## 1. Purpose & Design Constitution

This specification defines the complete reusable token system, 4-layer Konva + 2-layer DOM presentation stack, 3D-projected miniature pipeline, and screen architecture for **Pasa**.

- `RULES.md` governs all authoritative gameplay and server state. Visual treatments never alter or infer legality.
- **Blue (`#2F86EB`) is strictly reserved for the Blue Army.** Last-move highlights use warm sandstone/champagne tones, and capture/triumph flourishes use jade-emerald and antique gold.
- **Zero static pill badges, zero thick left accent stripes (`border-l-4`), zero `backdrop-filter` blur over live canvas, and minimum 44px mobile touch targets.**

---

## 2. Complete Design Token System (`src/index.css`)

### 2.1 Background & Surface Materials
| Token | CSS Var | Value | Role |
|---|---|---|---|
| Arena Backdrop | `--bg-arena` | `#151210` | Deep umbral carved teak/slate world backdrop |
| Elevated Arena | `--bg-arena-elevated` | `#221D19` | Primary header strips and dock surfaces |
| Slab Surface | `--bg-slab` | `#2A241F` | Framed 2.5D panels (`.slab-dark`) |
| Inset Tray | `--bg-slab-inset` | `#1D1815` | Segmented tracks, chronicle feed, stick tray |
| Ivory Plaque | `--bg-surface` | `#FFFDF8` | Optional sunlit ivory cards (`.slab-ivory`) |
| Board Light Square | `--board-light` | `#EDE2CC` | Classic Sandstone light square (bevel-shaded) |
| Board Dark Square | `--board-dark` | `#BFA882` | Classic Sandstone dark square (bevel-shaded) |
| Board Plinth Frame | `--board-frame` | `#2D231B` | Extruded Ashtapada wood/brass tabletop rim |
| Board Plinth Skirt | `--board-skirt` | `#18120E` | Lower 2.5D table drop skirt |

### 2.2 Army & Semantic Colours
| Token | CSS Var | Value | Role |
|---|---|---|---|
| Red Army | `--army-red` | `#E04842` | Red seat, pieces, bastion, and Chhatri crest |
| Blue Army *(strictly reserved)* | `--army-blue` | `#2F86EB` | Blue seat, pieces, bastion, and Shankha crest only |
| Yellow Army | `--army-yellow` | `#EBB528` | Yellow seat, pieces, bastion, and Surya crest |
| Green Army | `--army-green` | `#2EB374` | Green seat, pieces, bastion, and Chakra crest |
| Primary Gold Action | `--action-gold` | `#F6B92B` | Signature Play, Roll, and Claim buttons |
| Emerald Action | `--action-emerald` | `#26B36B` | Confirm, Equip, and Registration actions |
| Crimson Action | `--action-crimson` | `#D94842` | Forced pass unlock & destructive actions |
| Slate Action | `--action-slate` | `#3B332C` | Secondary tactile controls |
| Legal Destination | `--legal-move` | `#26B36B` | Quiet move beacon with specular glint |
| Selection Outline | `--selected-gold` | `#F7C744` | Selected square border & `-6.5px` piece lift |
| Last Move Destination | `--last-move-to` | `rgba(235, 206, 148, 0.34)` | Warm sandstone/champagne highlight (never blue) |
| Last Move Origin | `--last-move-from` | `rgba(218, 188, 134, 0.20)` | Subtle warm origin footprint |
| Warning / Throne | `--warning` | `#E38B1D` | Sinhasana beacon, dormant stasis, low-time (`<= 30s`) |
| Danger / Capture | `--danger` | `#D94842` | Capture crosshairs, threatened Raja halo, flagged clock |

### 2.3 Typography & Numeric Formatting
- `--font-display`: `'Bricolage Grotesque', 'Plus Jakarta Sans', system-ui, sans-serif` (`700–800`, `-0.025em` tracking)
- `--font-sans`: `'Plus Jakarta Sans', system-ui, sans-serif` (`500–800`)
- `--font-mono`: `'JetBrains Mono', ui-monospace, monospace` with `font-variant-numeric: tabular-nums` on clocks, scores, Elo ratings, USDC prizes, and `keccak256` transcript references.

### 2.4 Spacing, Sizing, Radii, Bevels & Borders
- `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-5: 20px`, `--space-6: 24px`
- `--touch-target-min: 44px` (enforced across mobile interactive controls)
- `--radius-sm: 8px`, `--radius-md: 12px`, `--radius-lg: 16px`, `--radius-xl: 20px`
- `--border-ink: #1B1511` (`2px` dark outer borders), `--border-slab: #453A31` (carved stone/wood rim)
- `--bevel-lip-sm: 3px`, `--bevel-lip-md: 4px` (physical 3D bottom lip on tactile game buttons)

### 2.5 Shadows, Lighting, States, Motion & Accessibility
- `--shadow-slab`: `inset 0 1px 0 rgba(255, 244, 224, 0.08), 0 5px 0 #120F0D, 0 12px 26px rgba(0, 0, 0, 0.42)`
- `--shadow-board`: `inset 0 2px 0 rgba(255, 232, 188, 0.22), 0 7px 0 #110C09, 0 18px 36px rgba(0, 0, 0, 0.62)`
- **Interaction States**: Hover increases specular luminance (`filter: brightness(1.05)`), active depresses physically (`translateY(3px)` with reduced lip), disabled flattens bevel and dims contrast safely.
- **Animation Timing & Easing**: `--ease-tactile: cubic-bezier(0.16, 1, 0.3, 1)`, `--dur-fast: 110ms`, `--dur-panel: 200ms`, `--dur-banner: 220ms`.
- **Focus, Contrast & Reduced Motion**: `--focus-ring: #F6B92B` (`2px solid` with `2px` offset on `:focus-visible`). `@media (prefers-reduced-motion: reduce)` collapses all CSS transitions/animations to `0.01ms` and disables particle bursts / tween overshoot in Konva.

---

## 3. 6-Part Presentation Stack (4 Konva Layers + 2 DOM Layers)

1. **DOM Layer 1 — Environmental Backdrop (`pointer-events: none`)**: Full-bleed courtyard/key-art plates (`lobby_sabha_diorama`, `courtyard_arena_surround`, `victory_fanfare_stage`, `academy_chaturaji_mural`) with zero embedded text, squares, or pieces.
2. **Konva Layer 1 — Courtyard Frame Layer (`listening: false`, cached)**: Carved limestone/teak surround, brass corner studs, and rotated 4-seat corner bastions. Redraws only on resize, theme, or orientation change.
3. **Konva Layer 2 — Grid & Tactical Overlays (`listening: true` on 8×8 grid surface; `listening: false` on overlays)**: Authoritative 8×8 Ashtapada squares, bevel grooves, recessed Sinhasana thrones, warm champagne last-move highlight, legal beacons, capture brackets, and coordinate labels.
4. **Konva Layer 3 — Sculpted Miniatures Layer (`listening: false`)**: HiDPI transparent-sprite `<KonvaImage>` tokens + Padati march chevrons + grounded contact shadows. Non-interactive so oversized sculptures never intercept square clicks.
5. **Konva Layer 4 — Transient Gameplay FX (`listening: false`)**: 60fps `BackEaseOut` move tween accents, jade/gold impact rings, pooled particle bursts, and floating `+N` popups.
6. **DOM Layer 2 — Interactive 2D Game HUD**: Corner Commander Plaques, 2v2 Alliance Tug Bar, Pashaka Throw Stage (`1` compact Konva layer), Sabha Turn Deck, Waiting Table Deck, Victory Podium, and Slide-Over Drawers.

---

## 4. Dimensional Miniature Pipeline Specification

- **Master Asset Format**: Procedural 3D triangle meshes (`Mesh3D` in `src/utils/miniatureMesh.ts`) defining lathed pedestals, stepped pavilions, elephant tusks/howdahs, stallion crests, curved river-galley hulls/sails, and sentinel helms/shields.
- **Camera & Lighting**: Consistent `28°` front-three-quarter elevated projection (`yaw = -12°`) with upper-left directional key light, warm fill light, rim highlight, ambient occlusion, and 2px silhouette ink contour rendered onto transparent HiDPI offscreen canvases (`src/utils/miniatureRenderer.ts`).
- **Rendering Resolutions & Dimensions**: Bucketed sprite sizes `{64, 96, 128, 160}` px (with DPR up to `2x`) matching tile bounds with consistent vertical hierarchy (`Padati < Nauka < Ashva ≈ Gaja < Raja`).
- **3-Axis Visual Separation**:
  1. **Material Finish** (`traditional_carved`, `gilded_royal`, `ganga_terracotta`, `minimal_war_room`)
  2. **Current Controller Ownership** (`controlledBy` pigment on primary body & outer plinth skirt)
  3. **Original Army Identity** (`piece.color` contrasting inner origin collar + crest jewel + canonical Padati march vector)
- **Cache Limits & Fallback**: Bounded LRU `MiniatureSpriteCache` capped at **160 entries** and **16 MiB RGBA memory** (`width * height * 4`). Falls back gracefully to DOM SVG silhouette projection when `HTMLCanvasElement.getContext('2d')` is unavailable (SSR/headless unit tests).
