# Pasa — Local Agent P-02 Environment & Baseline Audit

- **Task**: `P-02` — Local macOS environment setup & baseline audit
- **Owner**: Local/System Agent (Technical Lead)
- **Branch**: `work/local-foundation` (created from `main` @ `d1e5a60`)
- **Date**: 2026-12-05

---

## 1. Repository State at Audit

| Item | Actual State |
| :--- | :--- |
| Remote | `origin` → `https://github.com/realharshdiwan/pasa-pasa-v2.git` |
| Remote branches | `main` only (`d1e5a60eadd1dd9085069094588fc07cb8679e7d`) |
| `handoff/browser-agent` | **Does not exist** locally or on `origin` (verified with `git ls-remote --heads` and the GitHub branches API) |
| P-01 work | Present on `main` in commit `fcf0599` (app, tests, docs, assets, `docs/handoff/browser-agent.md`) |
| Working tree before P-02 | Clean |
| P-02 branch | `work/local-foundation`, based on `main`; `main` untouched |

Because the historical handoff branch is absent, the working branch was created from the
actual remote default branch. No history was rewritten and nothing was force-pushed.

The P-02 branch is currently **local only**: `git push` failed because HTTPS GitHub credentials
are unavailable in the non-interactive shell. It has no upstream configured yet.

---

## 2. Machine & Toolchain

| Item | Value |
| :--- | :--- |
| OS | macOS 26.6.2 (build `25G83`) |
| Architecture | `arm64` (Apple Silicon) |
| CPU cores | 10 |
| Memory | 16 GiB |
| Free disk | ~685 GiB |
| Homebrew | 7.0.18 |
| Git | 2.55.0 |
| Bun | 1.4.5 |
| Node.js | 24.22.3 |
| npm | 11.19.1 |
| TypeScript (local) | 7.0.2 |
| Vite (local) | 8.4.1 |
| Vitest (local) | 5.1.2 |
| tsx (local) | 4.23.15 |
| Python | 3.14.6 (Homebrew) |
| Blender | 5.3.0 (pre-existing `/Applications/Blender.app`; headless verified) |
| Supabase CLI | 3.5.0 (`supabase/tap`) |
| Foundry | 1.10.1 (`forge`, `cast`, `anvil`, `chisel`, `solar`) |
| Docker / Colima | **Not installed** |
| PostgreSQL / `psql` | **Not installed** |

### Setup actions performed

1. Installed Foundry with the official `foundryup` installer; added
   `~/.foundry/bin` to `~/.zshrc`.
2. Installed the official Supabase CLI from the `supabase/tap` Homebrew tap.
3. Confirmed the existing Blender 5.3.0 install and verified headless execution:
   `blender -b --factory-startup --python-expr "import bpy; print(bpy.app.version_string)"`.
4. Added `/opt/homebrew/bin/blender` as a wrapper script that execs the real app binary.
   A plain symlink breaks Blender's bundled Python stdlib lookup (`No module named 'encodings'`).
5. Untracked the generated `contracts/cache/solidity-files-cache.json` (it contained absolute
   container paths) and ignored `contracts/out/`, `contracts/cache/`, `contracts/broadcast/`.
6. No dependency versions, `package.json`, or lockfile were changed.

---

## 3. Baseline Verification

All commands were run from the repository root on the audit date.

| Check | Command | Result |
| :--- | :--- | :--- |
| Unit tests | `npm test` | **PASS** — 10 files, 49/49 tests (532 ms) |
| TypeScript | `npm run lint` (`tsc --noEmit`) | **PASS** — exit 0, no diagnostics |
| Production build | `npm run build` (`vite build`) | **PASS** — 3,633 modules, 368 ms; `index-*.js` 1,128.00 kB raw / 338.74 kB gzip (chunk-size warning) |
| Contract tests | `forge test -vv --root contracts` | **PASS** — 6/6 `PasaEscrowTest` tests; Solc 0.8.24, `via_ir` |
| Env preflight | `npx tsx scripts/verify-env.ts` | **PASS** — exit 0, 9 `WARN` (all secrets unset, local fallback active) |
| Dev server smoke | `npm run dev` + `curl /api/health`, `/api/leaderboard` | **PASS** — both HTTP 200; `{"ok":true,"rooms":0}` |

### Non-fatal observations

- `forge test` emits `error: expected base class or modifier, found abstract contract` from the
  bundled `solar` linter at `PasaEscrow.sol:91`. Compilation succeeds and all 6 tests pass; this
  is a linter false positive, not a compiler error.
- The first dev-server start logged a transient Vite HMR port `24678` conflict; the port was free
  immediately afterwards and the HTTP smoke test passed. No lingering process was left running.
- Vite warns about `__dirname` in `vite.config.ts` under the future native config loader.
- Vite warns that the single JS chunk exceeds 500 kB.

---

## 4. Environment Variables & Services

No `.env` file exists. No relevant variables are exported in the shell. Values were never printed.

Missing / unset (from `.env.example`):

- Public: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_WS_URL`,
  `VITE_PASA_ESCROW_ADDRESS` (defaults exist for chain ID, RPC URL, USDC address).
- Server-only: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`,
  `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PLATFORM_TREASURY_ADDRESS`,
  `ORACLE_PRIVATE_KEY`, `INTERNAL_ORACLE_SECRET`, `PASA_ESCROW_ADDRESS`.
- `GEMINI_API_KEY` / `APP_URL` are AI Studio runtime values and are not required for local play.

Local persistence status:

- No `supabase/config.toml`.
- No PostgreSQL listener on `5432` or `54322`.
- Supabase CLI is installed but **not authenticated** (`AccessTokenRequiredError`); no remote
  project is linked.
- The Supabase local stack cannot start until Docker (or Colima) is installed.

---

## 5. Blockers & Decisions Needed

1. **Database strategy (owner decision).** Choose either:
   - install Docker/Colima and run the Supabase local stack, or
   - provide a Supabase project URL/keys for a dedicated development project.
   No migration may be applied to a remote database without explicit approval.
2. **Credentials.** Auth, match persistence, Razorpay, and Base escrow flows remain unverified
   until development credentials are configured locally (never committed).
3. **Blender pipeline.** Tooling is ready; `scripts/blender/` and the atlas pipeline do not exist
   yet (P-03).
4. **Spec gap.** `supercell.design.md` referenced by `docs/agent-handoff.md` is still absent.
5. **Foundry cache.** The previously tracked cache file contained absolute container paths; it is
   now untracked and ignored.

---

## 6. Next Action

Proceed with **P-03 — Blender offline 3D sculpture & sprite atlas pipeline**. It is fully local,
needs no credentials, and unblocks P-07. P-04 should wait for the owner's database strategy
decision so that no remote schema is mutated prematurely.
