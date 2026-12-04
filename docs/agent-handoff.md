# pasa — coding-agent handoff

## purpose

Continue the existing Pasa application in a new coding-agent session after the previous agent reached its usage limit. This is a continuation of an existing codebase, not a greenfield rebuild.

The goal is a substantial, commercial-quality visual transformation with an original Pasa identity, inspired by the clarity, personality, tactile feedback and polish of Supercell games. Preserve working gameplay, authoritative rules, backend integrations and the current architecture wherever practical.

## files to place in the repository

Put the following files in the project, preferably under `docs/`:

1. `RULES.md` — authoritative Pasa / Tithitattva gameplay specification. Do not alter rules to make the UI easier to implement.
2. `supercell.design.md` — reference describing Supercell's **corporate marketing website**. It is not a specification for Supercell's in-game UI and must not be copied literally.
3. `docs/pasa-visual-transformation-blueprint.md` — the complete user-approved blueprint titled “Pasa — Production Visual Transformation, Miniature Pipeline & Full-App Blueprint”. Save the full text, not a shortened summary.
4. `docs/pasa-final-amendments.md` — the final amendments below, appended as constraints or merged into the blueprint.
5. Any existing `pasa-design-system.md` / `DESIGN_SYSTEM.md` files, if present. Inspect them and establish which is current; do not overwrite blindly.

If the complete blueprint is not yet saved as a file, ask the project owner to add it before implementation. Do not pretend this handoff summary contains every screen-level detail in the full blueprint.

## source-of-truth hierarchy

- `RULES.md` is the product owner's authoritative gameplay specification.
- Existing engine/server code, API handlers, database schema, WebSocket contracts and contract ABIs are the evidence for what is currently implemented. Verify them in the repository before wiring UI. If implementation and `RULES.md` disagree, report the discrepancy; do not silently change either.
- The latest approved visual transformation blueprint defines the intended redesign scope and art direction.
- `supercell.design.md` is inspiration/reference material only. It describes the corporate website, not the visual language of the games.
- Existing UI is a functional prototype, not a visual design reference. A cosmetic reskin is not an acceptable outcome.

## non-negotiable product direction

- Preserve the existing Pasa game and its working functionality. This is a redesign of an existing application, not a replacement game.
- Use a 2.5D presentation: atmospheric/dimensional courtyard and board surround, dimensional miniature pieces, but a top-down or near-orthographic playable 8×8 grid.
- Preserve exact square geometry, board coordinates, hit-testing, orientation transforms and legal-move feedback.
- Retain Konva and existing game logic wherever practical. Do not migrate rendering engines without a demonstrated technical need and an explicit proposal.
- Build genuine dimensional master piece assets or suitable sourced 3D models and render optimized transparent sprites. Do not simulate 3D by adding more gradients to flat vector discs.
- Keep material finish, current controller ownership and original army identity as three independent visual properties.
- Blue is reserved for the Blue army. Use neutral warm highlights for last move and jade/amber for generic effects.
- Environmental key art must contain no embedded UI text, logos, playable squares, coordinates or game pieces. The actual board and interactive entities must be rendered deterministically.
- Maintain mobile readability, minimum 44px touch targets, reduced-motion support and performance-aware caching.
- Apply the redesign consistently to the full application: lobby, mode selection, matchmaking/waiting, gameplay, results, profile/history, rankings, tournaments, Atelier, Academy, Rules, settings/account and recovery/error/loading states.

## final gameplay and engineering amendments

1. Treat the proposed rendering architecture as a six-part presentation stack: four justified Konva layers and two DOM layers. Keep layer count minimal and justify redraw boundaries. Count the separate Pashaka stage when measuring total canvas overhead.
2. Use `pointer-events: none` for non-interactive DOM decoration and `listening: false` for non-interactive Konva decoration. Ensure decorative sprites, shadows, bastions and particles cannot intercept board-square interactions.
3. Verify the meaning of `piece.color` and `controlledBy` against the actual engine types. The intended distinction is original army identity versus current controller. Transferred Padati must preserve their origin army's movement vector, promotion edge and piece-pool association.
4. Do not invent ranking tiebreakers. Use authoritative engine placements/results. Keep ordinary elimination rankings distinct from stagnation/deadlock ranking rules.
5. Add tests for Nauka's 32-square restriction; Padati forward movement and diagonal capture; no en passant; exact die mapping; Raja override; no voluntary pass; full-cycle forced-pass termination; 40-ply stagnation; and server-authoritative dice randomness, in addition to the special mechanics and coordinate tests in the blueprint.
6. Verify all endpoints, RPCs, WebSocket messages, database operations, Razorpay routes and contract methods against actual repository definitions. Never fabricate an endpoint or show fake transaction success. Clearly label missing functionality as a dependency.
7. Call a Keccak value a “match transcript hash” or “verification reference”. A hash displayed by itself is not proof that an outcome was valid; only claim verification when the actual transcript verification mechanism has run successfully.
8. Restore a complete reusable design-token system: surfaces, army/semantic colours, typography, spacing, shapes/bevels, elevation/lighting, interaction states, motion/easing, focus/contrast and reduced-motion behaviour. Avoid generic dashboard styling, excessive pill badges, thick accent stripes, unnecessary blur and decorative clutter.
9. Environmental artwork must never contain the actual playable grid. Board coordinates, squares, thrones, pieces and interaction targets remain programmatically rendered.
10. Distinguish compilation, unit tests, live gameplay tests, backend/contract verification and visual inspection as separate completion criteria.

## handoff procedure — do this before editing

1. Open the existing repository/workspace. Do not start from a fresh scaffold.
2. Inspect Git state first:
   - `git status --short`
   - `git diff --stat`
   - `git diff`
   - inspect untracked files and recent commits with `git log -5 --oneline`
3. Preserve all work from the previous agent. Do not run `git reset --hard`, `git clean -fd`, destructive checkout commands or broad overwrite scripts. Do not discard uncommitted changes.
4. Identify which changes are complete, partial, generated, broken or unverified. Check for unfinished asset files, modified components, tests, migrations and package changes.
5. Create a safe checkpoint/commit or a separate continuation branch only after inspecting the working tree and deciding how to preserve its current state. Do not force-push or rewrite shared history.
6. Read the project documentation and the files listed above. Inspect package scripts and available browser/test tooling before assuming commands such as `compile_applet`, `lint_applet` or `playwright-cli` exist.
7. Run the current baseline checks where practical and record existing failures separately from regressions.
8. Produce a concise continuation report: current branch/commit, changed files, what works, what is incomplete, test status, known blockers and next recommended task.
9. Only then begin implementation, in vertical slices. First prove one complete playable board slice (courtyard, exact 8×8 board, all five pieces, four army treatments, HUD, legal moves and one capture effect) before generating the full asset catalogue or redesigning every screen.

## instructions to the incoming coding agent

You are taking over an existing Pasa codebase from another coding-agent session. The previous agent reached its usage limit. Your first responsibility is to preserve and understand the current state, not to rewrite it.

Start in **audit-only mode**. Do not modify code during your first pass. Inspect the Git working tree, recent commits, current architecture, partially completed work, asset files, tests and the project documents. Verify the actual repository contracts and commands.

Return:

1. a summary of the current implementation and architecture;
2. a list of completed, partial and unfinished work from the previous agent;
3. a list of modified/untracked files and any risks to existing work;
4. discrepancies between `RULES.md`, the engine and the blueprint;
5. verified build/test/browser commands and their current results;
6. a sequenced implementation plan beginning with the playable visual vertical slice.

Do not stop after producing a plan once the audit is complete. After reporting the audit, continue with the approved implementation unless a genuine blocker or destructive decision requires the owner's input. Do not ask the owner to repeat information already present in the project documents.

During implementation:

- preserve existing game logic, multiplayer behaviour, server validation, payments and contract integration;
- use actual application state and verified APIs, not placeholder data;
- avoid broad refactors unrelated to the visual transformation;
- work in reviewable vertical slices and keep the app runnable;
- run relevant tests after each slice;
- inspect real browser renders at desktop, tablet and mobile sizes;
- compare against baseline screenshots and iterate when the transformation is merely cosmetic;
- report exactly what was changed, tested, not tested and left incomplete.

The acceptance standard is a visibly and materially transformed commercial-quality game experience, not a slightly restyled version of the prototype.
