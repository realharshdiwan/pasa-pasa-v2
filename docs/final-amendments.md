# Pasa — Final Specification Amendments (Mandatory)

## 1. Authoritative Rule Consistency
- Preserve the distinction between:
  - `piece.color`: original army identity.
  - `controlledBy`: current controlling seat/player.
- Verify these definitions against the actual engine implementation (`packages/engine/src/types.ts`, `board.ts`, `moves.ts`, `engine.ts`) before changing any types or rendering logic.
- Transferred Padatis retain their original army movement vector, promotion edge, and piece-pool association, while belonging to their new controller (`controlledBy`).
- Ensure conquered pieces, promoted pieces, and dormant Padatis always preserve this relationship.

## 2. Additional Rule Tests
Extend the existing test suite to cover the following omitted cases:
- Nauka's permanent restriction to its 32 starting-colour squares.
- Padati forward movement and diagonal capture.
- Absence of en passant.
- Exact Pashaka mapping: `2 = nauka`, `3 = ashva`, `4 = gaja`, `5 = padati`.
- Unrestricted Raja override.
- Zero voluntary passing.
- Full-cycle forced-pass match termination.
- 40-consecutive-ply stagnation termination.
- Server-authoritative dice randomness.

Derive all results from the authoritative game engine. Do not invent additional ranking tiebreakers. Distinguish ordinary elimination rankings from stagnation/deadlock rankings and use authoritative `player.placement` information.

## 3. Genuine Dimensional Asset Production
- The five master miniature designs (`Raja`, `Gaja`, `Ashva`, `Nauka`, `Padati`) must be genuine dimensional models or 3D-projected sculptural assets.
- Render them through a consistent camera, lighting, material, and transparent-sprite pipeline.
- Do not approximate dimensional sculptures using increasingly complicated flat vector discs.
- Preserve separate **Material Finish**, **Current Controller Ownership**, and **Original Army Identity** properties.
- Document master asset formats, rendering resolutions, sprite dimensions, cache limits, and fallback behaviour.

## 4. Interaction Integrity
- The 8×8 grid remains the authoritative interaction surface.
- Decorative sprite layers, oversized pieces, shadows, bastions, particles, and environmental decorations must remain non-interactive (`listening: false` in Konva, `pointer-events: none` in DOM) so they never intercept square interactions.
- Verify pointer-coordinate round-trips for all four board orientations (`0, 1, 2, 3`).

## 5. Complete Visual Token System
Document reusable tokens in `DESIGN_SYSTEM.md` and `src/index.css` for:
- Background and surface materials.
- Army and semantic colours (Blue `#2F86EB` strictly reserved for Blue Army; no `#6E9CCB` last-move tint or `#38BDF8` sky-blue flourish ripples).
- Typography and numeric formatting (`tabular-nums`).
- Spacing and sizing.
- Corner radii, bevels, and borders.
- Shadows and lighting.
- Component interaction states.
- Animation timing and easing.
- Focus, contrast, and reduced-motion behaviour.

Retain anti-slop discipline: no unnecessary pill badges, thick accent stripes, excessive backdrop blur over live canvas, or decorative interface clutter. Maintain a minimum 44px mobile interaction target.

## 6. Match Verification Terminology
- Refer to the `keccak256` value strictly as a **match transcript hash** or **verification reference**.
- Only describe it as verified when the actual transcript verification mechanism (`computeTranscriptHash(gameState) === gameState.transcriptHash`) has been executed successfully.

## 7. Honest Completion Criteria
- Verify all implementation commands and browser-testing tools exist in the current repository before relying on them.
- Distinguish successful compilation, automated tests, live gameplay verification, backend/contract verification, and visual inspection as separate completion criteria.
- Document outstanding dependencies and unverified functionality explicitly.
