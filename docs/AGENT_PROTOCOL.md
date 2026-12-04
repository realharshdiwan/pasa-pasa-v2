# Pasa — Two-Agent Development Protocol

This document governs coordination between the **Local/System Agent (Technical Lead)** and the **Browser-Based Agent (Frontend Specialist)** working on Pasa.

---

## 1. Permanent Role Division

### Local / System Agent — Technical Lead & Integrator
Owns architecture, infrastructure, backend security, offline 3D asset generation, and release verification:
- Blender installation and reproducible offline 3D modeling/rendering pipeline (`scripts/blender/`)
- Transparent PNG sprite atlas generation, optimization, and UV manifests (`public/assets/miniatures/`)
- Supabase CLI migrations, RLS policies, column-level grants, and security-definer RPCs (`supabase/migrations/`)
- Server-side Auth verification, guest receipt signing & atomic claiming, transactional match completion, and API contracts (`server.ts`, `workers/`, `api/`)
- Local PostgreSQL, Foundry (`forge test`), and full end-to-end integration testing
- Reviewing, resolving conflicts, merging branches into `integration/pasa-next`, and releasing to `main`

### Browser-Based Agent — Frontend & Visual Specialist
Owns visual fidelity, layout quality, and client interaction polish:
- Lobby, Academy, Rules, Profile, Rankings, Match History, Atelier, Tournaments, and Active Match UI (`src/components/`, `src/screens/`)
- Account & authentication UI flows consuming Local Agent API contracts
- Responsive layouts (`1440×900`, `768×1024`, `390×844`), accessibility (`>= 44px` mobile targets), and motion tuning
- Konva visual presentation, miniature preview integration, and browser visual regression audits

> **Strict Rule**: The Browser Agent consumes API contracts and asset manifests defined by the Local Agent. It must **never** invent backend endpoints or independently modify database migrations.

---

## 2. File Ownership Matrix

| Project Area | Primary Owner | Notes |
| :--- | :--- | :--- |
| `supabase/migrations/` | **Local** | Additive migrations only after inspecting existing schema history. |
| `server.ts`, `workers/`, `api/` | **Local** | Defines REST, WebSocket, webhook, and DB contracts. |
| `packages/engine/` | **Local** | Authoritative Chaturaji rules; changes require owner approval & rule tests. |
| `contracts/` | **Local** | Solidity `PasaEscrow` & Foundry tests. |
| `scripts/blender/` & `public/assets/miniatures/` | **Local** | Reproducible Blender assets, packed atlases, UV manifests. |
| `src/components/`, `src/screens/` | **Browser** | Consumes published APIs, Zustand store slices, and atlas manifests. |
| `DESIGN_SYSTEM.md` & `src/index.css` | **Browser** *(coordinated)* | Token changes affecting shared contracts require review. |
| `package.json`, `src/store/`, config files | **Single designated owner per task** | Never edited simultaneously across concurrent branches. |
| Final integration & QA | **Both (coordinated by Local)** | Local verifies backend/migrations/build; Browser verifies rendered UI. |

---

## 3. Git Branch Discipline

```text
main
│
├── handoff/browser-agent
│
├── work/local-foundation
│   ├── blender-pipeline
│   ├── supabase-auth
│   └── match-persistence
│
├── work/browser-ui
│   ├── account-interface
│   ├── match-history
│   └── atelier-interface
│
└── integration/pasa-next
```

1. Neither agent may commit directly to another agent's active working branch.
2. Backend/asset interface contracts must be merged or published before dependent `work/browser-ui/*` tasks begin.
3. No blind merges: the Local Agent audits diffs, verifies migrations/types, and resolves conflicts deliberately on `integration/pasa-next`.

---

## 4. Non-Negotiable Rules

1. **One Source of Truth**: `RULES.md`, `DESIGN_SYSTEM.md`, published API contracts, `docs/DECISIONS.md`, and `supabase/migrations/` are authoritative. Do not create competing specifications or parallel backends.
2. **No Unverified Completion Claims**: A compiling build does not mean authentication works; a generated sprite does not mean atlas slicing & memory budgets pass; unit tests do not substitute for live transactional DB/WS verification. Always report failures and unverified dependencies explicitly.
3. **Every Task Ends With a Checkpoint**: No agent leaves substantial uncommitted work or undocumented changes. Every task concludes with a clean branch commit (no secrets, build artifacts, `.playwright-cli/`, or `.aistudio/` scratch files) and the standardized handoff report below.

---

## 5. Mandatory Security & Credential Hygiene

- Never commit `.env*` secrets, bearer tokens, refresh tokens, `SUPABASE_SERVICE_ROLE_KEY`, Razorpay secrets, or oracle private keys.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` or server signing material to browser code.
- Derive authenticated player identity strictly from verified Supabase JWTs on server endpoints and WebSocket `JOIN` handshakes; never trust client-submitted `playerId`, scores, placements, or Elo deltas.
- Postgres RLS is not column-level ACL; enforce column-level `GRANT`s or security-definer RPCs for mutable user fields.

---

## 6. Standardized Agent Task Handoff Template

Every completed or handed-off task must conclude with this report format:

```markdown
# Agent Task Handoff

**Task ID:**
**Owner:**
**Branch:**
**Commit Hash:**

## Completed
- Actual files modified
- Functionality implemented
- Interfaces introduced

## Verification
- Commands executed
- Tests passed
- Tests failed
- Browser verification performed

## Outstanding
- Incomplete functionality
- Known bugs
- Dependencies
- Environment requirements

## Integration Notes
- Files that another agent may safely modify
- Files that must not be overwritten
- Dependencies on other tasks
- Migration or API changes

## Next Action
One clearly defined next task.
```
