# pasa — visual & interaction design system

> product: pasa (पासा)  
> visual direction: royal sabha arena (2.5d sculpted tabletop, bevel-shaded boards, dimensional gradient tokens, tactile 3d-beveled game chrome)  
> rules authority: `RULES.md` (single source of truth for gameplay and server validation)

## 1. purpose

This document defines the production visual language, tokens, 2.5D tabletop rendering, reusable Game UI kit, and screen architecture for Pasa (`DESIGN_SYSTEM.md` mirrors this file).

`RULES.md` remains the single source of truth for gameplay and server validation. Player-facing UI never exposes internal ruleset version labels, and visual effects never imply unvalidated rules.

## 2. product design principles

1. **the 2.5d board is the hero.** The extruded Ashtapada board and four corner commander plaques receive the largest visual area.
2. **dark carved arena framing heightens readability.** Warm umbral teak/slate surfaces (`#151210` / `#2A241F`) frame sunlit sandstone (`#EDE2CC` / `#BFA882`) and distinct army pigments (`#E04842`, `#2F86EB`, `#EBB528`, `#2EB374`).
3. **tactile 3d-beveled game controls.** `GameButton` (`gold`, `emerald`, `slate`, `ivory`, `crimson`) renders crisp dark contours, top specular highlights, and press depth.
4. **feedback is immediate and specific.** Smooth move tweens, capture crosshairs, expanding impact rings, floating `+N` Konva badges (`boardEffects.ts`), and kinetic `TacticalBannerOverlay` banners communicate every major play.
5. **zero static metadata pills.** Metadata uses clean `·` or `/` typographic separation rather than pill-shaped capsules.
6. **blue army exclusivity.** `#2F86EB` is reserved strictly for the Blue Army; primary CTAs use victory gold (`#F6B92B`) or emerald (`#26B36B`). Hot pink is excluded completely.

## 3. design tokens (`src/index.css`)

- **Arena & Slabs:** `--bg-arena: #151210`, `--bg-arena-elevated: #221D19`, `--bg-slab: #2A241F`, `--bg-slab-inset: #1D1815`, `--border-ink: #1B1511`, `--border-slab: #453A31`.
- **Board:** `--board-light: #EDE2CC`, `--board-dark: #BFA882`, `--board-frame: #2D231B`, `--board-skirt: #18120E`.
- **Actions:** `--action-gold: #F6B92B`, `--action-emerald: #26B36B`, `--action-slate: #3B332C`, `--focus-ring: #F7C744`.
- **Signals:** `--legal-move: #26B36B`, `--selected-gold: #F7C744`, `--last-move: #6E9CCB`, `--warning: #E38B1D`, `--danger: #D94842`.
- **Four Armies:** Red `#E04842` (highlight `#FF7D77`, rim `#8A231E`), Blue `#2F86EB` (highlight `#6FB4FF`, rim `#194B8B`), Yellow `#EBB528` (highlight `#FFE073`, rim `#8F620A`), Green `#2EB374` (highlight `#68DF9F`, rim `#155E3B`).
- **Typography:** `'Bricolage Grotesque'` (`700–800`) display + `'Plus Jakarta Sans'` (`500–800`) body + `'JetBrains Mono'` (`tabular-nums`) for clocks, scores, Elo, USDC, and hashes.

## 4. 2.5d board & piece pipeline

- **Board (`Board.tsx`):** Extruded wood/brass tabletop plinth, square bevel highlights & grooves, warm radial arena lighting wash, carved Sinhasana throne sanctums (`d1, h4, e8, a5`), `My Corner Bottom` default orientation + manual `Fixed North` toggle, and floating score popups.
- **Pieces (`PieceToken.tsx` + `pieceArt.ts`):** Grounded double-oval shadow, two-tier circular pedestal with conquered origin-color collar & inner controller ring, `+2.1px` 2.5D extrusion thickness, top-left directional gradient fill, and crisp ivory/gold engraved relief linework, cached at up to 2x DPR via Konva bitmap caching.

## 5. game ui kit & screens

- **Reusable Kit (`src/components/game-ui/`):** `GameButton`, `GameSlab`, `CommanderCrest`, `CornerPlayerPlaque`, `TacticalBannerOverlay`, `GameBrandMark`.
- **Screens:** `Lobby.tsx` (Hero preview + mode tiles + gold Play CTA + Hall of Senapatis + mobile bottom dock), `OnlineGame.tsx` (Corner plaques + 2v2 tug bar + `PashakaStick` / `SabhaTurnBanner` + tabbed Chronicle/Comms + victory podium), `OnboardingAcademy.tsx` (interactive division inspector + 3 playable drills + Skip), `SlideOverDrawer.tsx` (`AtelierStore` & `RulesDrawer`), and `Tournaments.tsx` (free-entry `sabha_diceless` cups & direct Base USDC self-claim).
