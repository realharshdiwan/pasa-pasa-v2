# pasa — visual constitution

**version:** 1.0 working draft  
**created:** 6 december 2026  
**reference implementation:** `integration/pasa-next`  
**status:** creative direction proposed; existing technical constraints remain locked unless explicitly changed

---

## 1. the north star

**pasa should feel like a royal strategy gathering brought to life on a beautifully crafted tabletop.**

It is not chess with extra seats, a generic medieval fantasy game, or a 3d tech demo. Its identity comes from the combination of:

- the cultural and strategic character of Chaturaji;
- a tactile courtyard board, like a ceremonial object placed on a table;
- sculpted miniature armies with distinct material identities;
- responsive, restrained interaction that makes every move feel intentional;
- a calm, legible interface that never competes with the board.

The intended impression is **ceremonial, tactile, sculptural, strategic and alive**. It should feel premium without becoming sterile, ornate without becoming noisy, and expressive without sacrificing readability.

### the one-line test

> every element should make the game clearer, more tactile, or more memorable. if it does none of these, it probably does not belong.

## 2. design principles

### 2.1 gameplay is the highest authority

The game state and legal actions always outrank visual flourish. Visual effects must never imply a legal move, result, threat or verification state that the engine has not established.

### 2.2 tactile, not toy-like

Use believable material response, carved edges, weight, contact shadows, bevels and controlled highlights. Avoid the cheap-plastic look, excessive gloss, oversized outlines and noisy gradients.

### 2.3 ornament has a hierarchy

The board and pieces are the main spectacle. The interface is supporting craftsmanship. Decorative detail must not reduce contrast, cover information or make a control harder to identify.

### 2.4 distinct, but related

The four armies should feel like four cultures with their own visual signatures. They must still look like members of the same game and use a shared scale, camera, lighting grammar and unit hierarchy.

### 2.5 animation communicates

Motion should explain selection, movement, impact, state change and reward. It should not run constantly just to make the screen look busy.

### 2.6 mobile is a first-class platform

The board, pieces, text and controls must remain legible and usable on a phone. Detail that only works in a large desktop screenshot is not production-ready detail.

## 3. the visual world

### 3.1 environment

The established world is a warm, shadowed sabha courtyard: carved teak or dark stone, sandstone, aged metal and warm ambient illumination. Environmental artwork is atmospheric framing, not a second interface.

Background plates should contain no baked-in text, board squares or game pieces. Keep the playable board and live interface as separate, crisp layers.

### 3.2 board

The board is an 8×8 Ashtapada surface presented as a physical tabletop object.

- light squares: `#EDE2CC`
- dark squares: `#BFA882`
- frame: `#2D231B`
- lower skirt: `#18120E`
- last-move treatment: warm champagne, never blue
- legal destinations: restrained jade/emerald beacons
- selection: warm gold outline and a small physical lift

The board must remain the highest-contrast interactive surface. Do not let scenery, particles, plaques or decorative borders compete with square readability.

### 3.3 interface materials

The existing UI language is carved, beveled and tactile:

- dark slabs for the main game chrome;
- ivory plaques for selected light surfaces;
- 2px dark outer borders and restrained specular edges;
- physical button lips and small press-depth feedback;
- solid or opaque surfaces around the live canvas.

Do not introduce glassmorphism, blur over the board, thick left accent stripes, static pill badges or gratuitous gradients. Avoid making every panel look like a button.

## 4. colour constitution

The live CSS in `src/index.css` is the implementation source of truth. The values below are the current values inspected on `integration/pasa-next`; do not silently invent replacements in a design task.

### 4.1 world and surface palette

| role | value |
|---|---|
| arena | `#151210` |
| elevated arena | `#221D19` |
| slab | `#2A241F` |
| inset slab | `#1D1815` |
| board light | `#EDE2CC` |
| board dark | `#BFA882` |
| board frame | `#2D231B` |
| primary light ink | `#FFF9EE` |
| dark primary ink | `#1E1915` |
| secondary light ink | `#C2B5A2` |

### 4.2 army pigments — locked

| army | identity pigment | highlight | rim |
|---|---|---|---|
| red / sindoor | `#E04842` | `#FF7D77` | `#8A231E` |
| blue / neel | `#2F86EB` | `#6FB4FF` | `#194B8B` |
| yellow / haldi | `#EBB528` | `#FFE073` | `#8F620A` |
| green / mehendi | `#2EB374` | `#68DF9F` | `#155E3B` |

**blue is reserved exclusively for the blue army.** Never use blue for generic selection, last-move, legal-move or decorative effects.

Army identification must not rely on colour alone. Preserve the existing crest, notch, base and directional identity cues. This is especially important for colour-vision accessibility and reduced-size boards.

### 4.3 action and state colours — locked

| role | value | usage |
|---|---|---|
| gold action | `#F6B92B` | primary play, roll and claim actions |
| emerald action | `#26B36B` | confirm, equip and registration actions |
| crimson action | `#D94842` | destructive or danger states |
| slate action | `#3B332C` | secondary controls |
| selection gold | `#F7C744` | selected square and piece lift |
| last move destination | `rgba(235, 206, 148, 0.34)` | destination footprint |
| last move origin | `rgba(218, 188, 134, 0.20)` | origin footprint |
| warning | `#E38B1D` | warning, throne and low-time cue |

Yellow army pigment and gold action colour are close in hue. Their meanings must be distinguished through placement, shape, contrast and labels—not by shifting the canonical army colour.

## 5. four army identities

These are **working art directions**, not fixed lore or final faction names. They add personality through material, trim, crest and secondary ornament. The canonical army pigments remain unchanged.

### red — sindoor / the crimson court

**character:** resolute, martial, tenacious.  
**material language:** deep lacquer, fired terracotta, dark copper and restrained warm-metal details.  
**ornament cues:** shield geometry, disciplined banding, protective forms and strong vertical accents.  
**avoid:** blood splatter, spikes everywhere, aggressive flames or a villain-coded aesthetic.

### blue — neel / the sapphire dominion

**character:** strategic, measured, mobile.  
**material language:** blue enamel, cool silver, dark polished wood and precise metal inlay.  
**ornament cues:** flowing lines, wave or wind references, clean repeated patterns and maritime craft.  
**avoid:** turning the pieces into modern naval equipment or using blue as a generic effect colour elsewhere in the game.

### yellow — haldi / the sun court

**character:** prestigious, ceremonial, authoritative.  
**material language:** sun-warmed gold, brass, ivory and selective amber enamel.  
**ornament cues:** solar geometry, radial engraving, ceremonial crowns and balanced symmetry.  
**avoid:** making every surface bright gold; preserve shadow, material variation and clear army-yellow identity.

### green — mehendi / the emerald court

**character:** enduring, composed, prosperous.  
**material language:** jade-like green, carved stone, aged bronze and subtle botanical relief.  
**ornament cues:** stepped temple geometry, leaf-like engraving used sparingly, stable broad forms and carved borders.  
**avoid:** making the army look like forest elves, generic nature fantasy or glowing poison-green magic.

### shared rules across all armies

- equivalent units retain the same visual hierarchy and approximate footprint;
- the same unit is recognisable across all four armies at small size;
- all armies receive equal modelling, lighting and texture quality;
- faction identity lives mainly in finish, trim, crest, controlled ornament and selected geometry—not in arbitrary scale changes;
- army distinction must survive grayscale and a small-board readability check.

## 6. unit identity and hierarchy

The five established Chaturaji divisions are `raja`, `gaja`, `ashva`, `nauka` and `padati`.

| unit | visual read | primary silhouette cue |
|---|---|---|
| raja | command and authority | tallest, central, crowned/finial silhouette |
| gaja | mass and protection | broad, grounded elephant form with howdah |
| ashva | speed and manoeuvre | directional horse-head/bust profile |
| nauka | reach and passage | long horizontal hull and sail profile |
| padati | disciplined presence | compact sentinel with clear shield/weapon read |

The current master height hierarchy is `raja 1.00`, `gaja 0.94`, `ashva 0.92`, `nauka 0.88`, `padati 0.74`. Preserve its intent unless playtesting proves that a unit becomes unclear at actual tile size.

Do not add detail uniformly. Each unit needs one dominant read, a few supporting features and a quiet base. At the smallest supported size, silhouette beats engraving.

## 7. miniature production language

### 7.1 master geometry and variants

Build one coherent master sculpt for each unit, then apply the four army identities and approved finishes as controlled variants. The first production pass should improve one complete army and validate the system before expanding the other three.

Do not create four unrelated interpretations of the same unit. Future army-specific geometry should be limited to interchangeable crests, finials, armour plates, banners or similarly controlled parts unless a full silhouette change has been explicitly approved.

### 7.2 existing finishes — preserve and refine

| pipeline id | current label | material intent |
|---|---|---|
| `traditional_carved` | carved enamel | army body colour, warm ivory trim, restrained gold crest |
| `gilded_royal` | matte obsidian & gold-leaf | dark obsidian body, gold trim and ceremonial highlight |
| `ganga_terracotta` | sun-baked clay | terracotta body, matte surface, warm pale trim |
| `minimal_war_room` | war-room alloy | army body, cool metal trim and cleaner technical finish |

These are four cosmetic finishes, not four army identities. A finish must not erase the underlying army colour or origin identity.

### 7.3 camera, lighting and render discipline

The current pipeline uses a consistent orthographic front-three-quarter view: 28° elevation and −12° azimuth, with fixed staging and transparent output. Preserve this shared camera across all armies and finishes.

Lighting should reveal form, not flatten it:

- one clear upper-left key light;
- warm fill to retain readable shadow detail;
- restrained rim separation;
- contact shadow grounded to the base;
- highlights controlled enough to preserve material texture;
- no clipped metallic hotspots or muddy dark-on-dark silhouettes.

### 7.4 atlas and runtime constraints — locked

- offline Blender production; do not introduce Three.js or a runtime 3d scene;
- transparent PNG sprite atlases, 320×320 px per unit cell, five columns;
- 1600×320 px atlas per army/finish combination;
- current runtime sprite buckets: 64, 96, 128 and 160 CSS px;
- preserve procedural TypeScript renderer as the fallback;
- do not runtime-tint Blender atlas sprites;
- keep the four-layer Konva board and authoritative hit-testing model;
- observe existing atlas concurrency, DPR and sprite-cache budgets; measure total runtime memory rather than assuming the sprite cache is the whole cost.

## 8. board and interface composition

### 8.1 hierarchy during a match

1. board and current game state;
2. active player / turn / clock information;
3. available actions and legal move feedback;
4. secondary information such as chat, chronicle and stats;
5. ambient decoration.

The hierarchy may shift for a specific moment—such as a victory state—but never make a decorative effect obscure the board or the legal action.

### 8.2 typography

- display: Bricolage Grotesque for headings and short expressive labels;
- body: Plus Jakarta Sans for interface content and controls;
- mono: JetBrains Mono for clocks, scores, ratings, room codes, prices and hashes;
- use tabular numerals where values update;
- keep labels concise; avoid long all-caps blocks and ornamental type that harms legibility.

### 8.3 component texture

Reuse the established `GameButton`, `GameSlab`, `CommanderCrest`, `CornerPlayerPlaque` and `TacticalBannerOverlay` conventions. New components should feel related to these without turning every surface into a thick beveled card.

## 9. motion constitution

### 9.1 motion has a job

Every animation must serve one of these purposes: orientation, causality, confirmation, emphasis or celebration. Ambient motion must be rare and low amplitude.

### 9.2 move sequence

1. **select:** a quiet gold outline; legal destinations appear clearly.
2. **lift:** the piece rises slightly; the contact shadow separates from the base.
3. **travel:** smooth, readable interpolation; a restrained arc or tilt only where it reinforces weight and direction.
4. **land:** compact settle/bounce and a small impact cue.
5. **confirm:** destination footprint or state banner provides clear feedback.

The movement should feel weighty but not sluggish. Avoid exaggerated flight paths that make the board state hard to track.

### 9.3 priority order

1. selection and legal-move feedback;
2. piece movement and landing;
3. capture feedback;
4. check/threat and special rule feedback;
5. turn/round transitions;
6. victory and reward presentation;
7. idle animation.

Do not start with breathing pieces, waving banners or constant particles. First make a single normal move and a capture feel excellent.

### 9.4 motion safety

Respect `prefers-reduced-motion`. Remove or simplify travel overshoot, particles and screen movement without removing critical state feedback. Motion must not be the only way to communicate a state.

## 10. sound and feedback

Sound should reinforce material and action: wood/stone contact, metal accents, a distinct stick throw, a restrained capture cue and a memorable but not overwhelming victory signature.

Use silence intentionally. Do not layer a sound on every tiny hover or decorative effect. Audio must remain optional and respect the existing mute and sound-pack controls.

## 11. accessibility and legibility gates

A visual asset or screen is not approved until it passes these checks:

- important piece silhouettes remain recognisable at 64px sprite size;
- all four armies remain distinguishable without colour alone;
- selected, legal, last-move and threat states are distinct;
- labels and controls remain readable at 390×844;
- interactive targets meet the 44px minimum;
- focus is visible for keyboard users;
- reduced-motion mode retains clear feedback;
- no piece sprite intercepts the authoritative board hit area;
- no horizontal overflow at 390×844, 768×1024 or 1440×900;
- no effect hides a clock, move, legal destination or important status.

## 12. performance and implementation boundaries

The visual constitution does not supersede the architecture decisions:

- Blender is an offline content tool, not a runtime renderer;
- Konva remains the board presentation and interaction layer;
- the engine remains the only authority on rules and legal moves;
- the existing 4-layer board and single authoritative hit surface remain intact;
- sprite atlas variants are pre-rendered; no runtime tint filters on atlas sprites;
- test on real Android hardware as well as desktop browser;
- optimize texture and cache use before adding ambient animation or high-frequency effects.

## 13. what to borrow from supercell — and what not to

This is a craft reference, not a visual template. Supercell's public UI/UX material describes an iterative process, high attention to small interactions, restrained menu choices, purposeful use of textures and shadows, collaboration across design and engineering, and a focus on player experience rather than novelty for its own sake.

**Translate those principles into pasa:**

- make a selection, move, landing and capture feel deliberate;
- use shadows and material contrast to guide attention;
- show fewer, clearer actions at a time;
- maintain consistent visual language across screens and features;
- polish the smallest repeated interactions before adding spectacle;
- test work against actual player needs and device constraints.

**Do not copy:** Clash Royale's shapes, iconography, typography, card framing, colour language, reward presentation or character proportions. Pasa's identity is a ceremonial Chaturaji tabletop with sculpted miniatures and warm material craft.

Public references:

- [On the Job: A UI/UX Artist's Story — Supercell, 22 April 2022](https://supercell.com/en/news/job-uiux-artists-story/7644/): iterative polish, subtle interaction details, restrained menus, and purposeful texture/shadow use.
- [Senior UX/UI Artist, Clash Royale — Supercell](https://supercell.com/en/careers/senior-uxui-artist-clash-royale/54dd1d43-0075-496a-8948-a5f9375f5960/): readable and satisfying UI, complete player flows, responsive motion, consistency with established art direction, and reusable visual standards.

These public materials are evidence of Supercell's stated craft priorities, not a complete published Supercell design-system specification. We do not have their internal design tokens or production bible, and should not pretend otherwise.

## 14. production workflow

### phase a — lock the art direction

Produce a single concept sheet containing all five units in all four army identities, using the same camera and neutral lighting. Keep this first sheet focused on silhouette, colour/material blocks and crest language—not micro-detail.

### phase b — prototype one complete army

Choose one army and render all five units. Put them on the actual Pasa board at real gameplay size. Check the smallest sprite bucket, selected state, move state and capture state.

### phase c — validate the system

Approve only when the unit hierarchy reads, the materials separate clearly from the board, the army remains identifiable, and the assets survive real mobile scaling.

### phase d — expand

Apply the approved production grammar to the other three armies. Reuse the common geometry and camera, changing only approved faction treatments and interchangeable parts.

### phase e — animate

Implement selection, lift, travel, landing and capture using the existing Konva presentation. Do not introduce a new rendering engine to achieve these effects.

## 15. decision register

| decision | status | note |
|---|---|---|
| warm obsidian / sandstone / gold world | locked | existing design system |
| four canonical army pigments | locked | existing code and Blender config |
| 5 unit types and hierarchy | locked | current engine/art pipeline |
| Blender sprite atlases + procedural fallback | locked | no runtime Three.js |
| 4-layer Konva board | locked | preserve hit-testing model |
| four army cultural directions | proposed | validate with concept sheet |
| faction-specific geometry | limited / open | begin with materials and interchangeable details |
| movement animation grammar | proposed | prototype on existing tween system |
| idle animation | deferred | only after core move/capture polish |
| final lore/faction names | open | do not encode names in assets yet |

## 16. source-of-truth notes and known drift

This document was grounded in the following files inspected on `integration/pasa-next`:

- `DESIGN_SYSTEM.md`
- `src/index.css`
- `docs/DECISIONS.md`
- `docs/blender-miniature-pipeline.md`
- `scripts/blender/pasa_config.py`
- `scripts/blender/pasa_materials.py`
- `scripts/blender/pasa_models.py`

The implementation files should win when a descriptive document disagrees with runtime code. In particular, the browser-side `DESIGN_RULES.md` summary describes timing token names/values that do not exactly match the live CSS variables (`--dur-fast`, `--dur-panel`, `--dur-banner` and `--ease-tactile`). Reconcile those references when updating the repo documentation; do not change motion tokens merely to make documents agree.

The Blender pipeline prose also describes denoising as disabled for deterministic output, while the inspected `scripts/blender/pasa_config.py` currently sets `denoise: True`. Treat this as a documentation/configuration discrepancy to resolve separately before relying on byte-identical render claims. Do not silently alter the render pipeline as part of an art-direction task.

Before committing this document to the repository, stamp the exact commit SHA that was used for the final review.
