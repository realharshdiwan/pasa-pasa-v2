# Agent Task Handoff — P-04

**Task ID:** P-04 — Supabase auth, column-level security, guest receipt & match persistence
**Owner:** Local/System Agent
**Branch:** `work/local-foundation-supabase-auth`
**Base:** `integration/pasa-next` @ `adb1bd0`
**Commit Hash:** _(this handoff commit)_
**Date:** 2026-12-05
**Status:** **Audit and design draft complete — NOT applied remotely**

---

## Completed

### Files added

- `supabase/migrations/004_account_security_and_match_persistence.sql`
  - Additive, idempotent-where-possible migration building on `001`–`003`.
- `docs/supabase-p04-security-and-api-contracts.md`
  - Full schema audit, migration design, security model, JWT/WS auth design,
    REST API contracts, threat model, and staged apply/rollback plan.
- `docs/handoff/local-agent-p04.md` (this file).

### Files modified

- `.env.example` — documents `GUEST_RECEIPT_SECRET` and optional
  `SUPABASE_JWT_SECRET` (no values).
- `.gitignore` — ignores Supabase CLI local state (`supabase/.temp/`).
- `docs/WORK_QUEUE.md` — P-04 status updated to audit/design-complete, not applied.

### Migration 004 scope

- `public.user_preferences` (cross-device `auto_rotate_board`, `audio_muted`)
  with `seed_user_preferences()` trigger on `public.users`.
- `public.match_participants` normalized from `matches.seats` with a bot/guest/
  user identity CHECK, per-match/user uniqueness, and history indexes.
- `public.guest_receipts` + `public.guest_claims` for server-signed, single-use
  guest history claiming.
- `public.wallet_link_nonces` + `public.wallet_binding_audit` for EIP-191 wallet
  binding with single-use nonce and case-insensitive uniqueness.
- Column-level grants and RLS for all new and sensitive tables.
- `SECURITY DEFINER` RPCs:
  - `public.update_profile(text, text, jsonb)` — `authenticated`
  - `public.issue_wallet_nonce(text, int)` — `authenticated`
  - `public.consume_wallet_binding(uuid, text, text, text)` — `service_role`
  - `public.complete_match(jsonb)` — `service_role`, atomic match + Elo
  - `public.claim_guest_matches(uuid, uuid)` — `service_role`
- `public.try_uuid(text)` helper for legacy JSONB UUID parsing.

### Design artifacts

- Verified Supabase JWT auth for REST (JWKS/`jose`, claim checks, fail-closed).
- WebSocket auth design: recommended 60-second single-use room ticket
  (`POST /api/ws-ticket`) plus an alternative first-frame `AUTH` fallback.
- Contracts: `GET/PATCH /api/profile`, `POST /api/profile/wallet/nonce`,
  `POST /api/profile/wallet/bind`, `POST /api/guest/session`,
  `POST /api/guest/receipt`, `POST /api/profile/claim-guest`,
  `GET /api/matches?playerId=...`.
- Threat model, column-grant matrix, RPC execute matrix, and RLS matrix.

---

## Verification

| Check | Command | Result |
| :--- | :--- | :--- |
| SQL syntax | `pgsql-parser` (`libpg_query` 13) | **PASS** |
| Full chain 001→004 | PGlite (WASM Postgres) with Supabase role/auth stubs | **PASS** |
| Behavioral RPC suite | PGlite harness, 20 checks | **20/20 PASS** |
| Preferences trigger seeds new accounts | PGlite | **PASS** |
| `update_profile` (username/avatar/prefs) | PGlite as `authenticated` | **PASS** |
| `authenticated` blocked from `users.wallet_address` SELECT/UPDATE | PGlite | **PASS** (permission denied) |
| `authenticated` blocked from `wallet_link_nonces` SELECT | PGlite | **PASS** |
| `authenticated` blocked from `complete_match` execution | PGlite | **PASS** |
| Wallet nonce issue → bind → normalize | PGlite | **PASS** |
| Wallet nonce replay rejected | PGlite | **PASS** |
| `complete_match` inserts match/participants plus atomic Elo | PGlite | **PASS** |
| Only verified non-bot seats receive Elo | PGlite | **PASS** |
| `complete_match` retry is idempotent (no Elo replay) | PGlite | **PASS** |
| Guest receipt claim reassigns history | PGlite | **PASS** |
| Guest receipt replay is idempotent | PGlite | **PASS** |

Additional repository checks re-run on the branch:

| Check | Command | Result |
| :--- | :--- | :--- |
| Unit tests | `bun run test` | **PASS** — 55/55 |
| TypeScript | `bun run lint` | **PASS** — `tsc --noEmit` |
| Production build | `bun run build` | **PASS** |

**Not performed (intentionally):**

- Remote migration apply — **not applied** pending owner review.
- Live Supabase Auth / WS / RPC integration — pending apply.
- Frontend account/history implementation — out of P-04 scope (P-05/P-06).

**Remote schema inspection:** performed after the MCP was re-bound to
`cgwjoywdhjzgobawrrdx`. The project is **active and empty** (PostgreSQL 17.12,
no migration history, no `public` tables, no `auth.users`). Migrations
`001`–`003` were never applied there, so the full `001 → 004` chain is the first
apply. Advisors report no lints.

The PGlite harness lives outside the repository
(`.../opencode/sqlcheck/`) and does not replace a real Supabase staging apply.

---

## Outstanding

### Blockers (owner action)

1. **`pasa-dev` is a fresh, empty project.** Apply the full chain `001 → 004` in
   order; no prior schema exists.
2. **Confirm the project ref.** MCP is now bound to `cgwjoywdhjzgobawrrdx`
   (`https://cgwjoywdhjzgobawrrdx.supabase.co`) and re-authenticated.
3. **Fill local `.env`** directly (never in chat): paste
   `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and
   `GUEST_RECEIPT_SECRET` (generate: `openssl rand -hex 32`). The project URLs
   are pre-filled (not secret).

### Decisions requested

4. **Guest Elo policy** — proposed: claiming attaches history only, no
   retroactive Elo replay. Confirm.
5. **Public wallet visibility** — proposed: revoke client `SELECT` on
   `users.wallet_address` and `tournament_entries.payout_wallet_address`, serve
   via owner/admin API. Confirm no P-05/P-06 screen depends on public wallets.
6. **Guest identity model** — proposed: server-signed guest tokens, no Supabase
   anonymous users. Confirm.
7. **Auth providers** — P-05 owns the choice; P-04 only verifies issued tokens.

### Follow-on implementation (after migration approval)

8. Remote schema preflight/drift reconciliation (SQL in design doc §9.1).
9. Staging apply on a Supabase dev branch, run advisors + RPC smoke tests.
10. Update `workers/game-server/src/supabaseSync.ts` to call `complete_match`.
11. Add WS ticket/JWT verification in `server.ts`; stop trusting `JOIN`
    `playerId`.
12. Add profile, wallet, guest, and match-history REST endpoints per the
    contracts.
13. Derive tournament registration wallet from the verified profile, and redact
    payout wallets in tournament reads.

---

## Integration Notes

- **Do not overwrite** `supabase/migrations/001`–`003`; `004` is additive.
- **Do not apply** `004` to `pasa-dev` until the owner reviews this handoff and
  the design doc, and the project is active.
- P-05/P-06 may read the contracts in
  `docs/supabase-p04-security-and-api-contracts.md` §8, but must not invent
  endpoints or change migrations.
- `SUPABASE_SERVICE_ROLE_KEY`, `GUEST_RECEIPT_SECRET`, and
  `SUPABASE_JWT_SECRET` stay server-side only.
- Branch name uses `work/local-foundation-supabase-auth` because the requested
  `work/local-foundation/supabase-auth` collides with the existing
  `work/local-foundation` ref.
- `main` is untouched (`d1e5a60`).

---

## Next Action

Owner reviews this handoff and the design doc, fills the remaining `.env` keys,
and approves the first apply. The agent then applies `001 → 004` in order to the
empty `pasa-dev` project (optionally starting on a development branch) and
verifies each step with advisors + RPC smoke tests.
