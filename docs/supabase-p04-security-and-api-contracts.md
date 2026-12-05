# Pasa P-04 — Supabase Security Model, JWT Auth & API Contracts

- **Task**: P-04 — Supabase auth, column-level security, guest receipt & match persistence
- **Owner**: Local/System Agent
- **Branch**: `work/local-foundation-supabase-auth`
- **Base**: `integration/pasa-next` @ `adb1bd0`
- **Status**: **Audit and design complete; migration drafted; NOT applied remotely**
- **Migration draft**: `supabase/migrations/004_account_security_and_match_persistence.sql`
- **Date**: 2026-12-05

> This document is the owner-review artifact required before any remote
> migration is applied. No production or remote schema was modified.

---

## 1. Executive Summary

The existing Supabase schema (migrations 001–003) covers the competitive core,
but it has four structural gaps:

1. **No normalized match participants.** Seats live in `matches.seats` JSONB,
   which makes player history queries and guest claiming awkward.
2. **Non-atomic match completion.** `workers/game-server/src/supabaseSync.ts`
   posts the match, then performs per-seat read-modify-write Elo upserts. A
   crash or concurrent completion can lose or double-apply rating changes.
3. **No column-level ACL.** `anon`/`authenticated` rely on RLS row policies for
   `UPDATE`, which does not protect individual columns such as
   `equipped_loadout`, `seasonal_crest`, or `wallet_address`.
4. **No verified identity on WebSocket or guest flow.** `JOIN` trusts a
   client-supplied `playerId`, and tournament registration binds a wallet from
   the request body without a signature.

Migration `004` addresses these additively:

- `user_preferences` for cross-device profile preferences.
- `match_participants` normalized from `matches.seats`, with bot/guest handling.
- `guest_receipts` + `guest_claims` for server-signed, single-use guest history.
- `wallet_link_nonces` + `wallet_binding_audit` for signed wallet binding.
- Column-level grants and RLS for every new and sensitive table.
- Security-definer RPCs:
  - `update_profile(...)`
  - `issue_wallet_nonce(...)`
  - `consume_wallet_binding(...)`
  - `complete_match(jsonb)` — atomic match + Elo
  - `claim_guest_matches(...)`

The migration was parsed with `libpg_query` and executed end-to-end against an
in-process WASM Postgres (PGlite) with Supabase role/auth stubs; 20/20
behavioral checks passed. It was **not** applied to the remote project.

---

## 2. Project & Environment State (observed)

| Item | Observed State |
| :--- | :--- |
| Supabase project ref | `cgwjoywdhjzgobawrrdx` |
| Supabase project URL | `https://cgwjoywdhjzgobawrrdx.supabase.co` |
| Project status | **ACTIVE_HEALTHY** |
| PostgreSQL version | 17.12 |
| Applied migrations | **none** (`supabase_migrations.schema_migrations` does not exist) |
| Public tables | **none** |
| `auth.users` rows | **0** |
| Installed extensions | `pgcrypto 1.3`, `uuid-ossp 1.1`, `supabase_vault 0.3.2`, `pg_stat_statements 1.11` |
| Health/security/performance advisors | **available, no lints** |
| Edge functions | none |
| Development branches | none |
| Notebooks | none |
| Supabase CLI | 3.5.0 installed |
| CLI authentication | not logged in (`AccessTokenRequiredError`) |
| `supabase/config.toml` | absent |
| Local `.env` | created as a skeleton; project URL pre-filled, keys blank |
| Local Postgres/Docker | not installed (P-02 finding) |

**Critical finding:** the connected project is a **fresh, empty `pasa-dev`**. It
has no migration history and no `public` tables, so migrations `001`–`003` have
**not** been applied remotely. The earlier assumption that the remote already
held `001`–`003` is void. The full chain `001 → 004` must be applied to this
project (ideally after a dry run on a Supabase development branch).

The previous MCP binding pointed at the wrong ref (`igfxjwhcbgnqusygehbc`, which
was `INACTIVE`). It has been re-pointed to `cgwjoywdhjzgobawrrdx` and
re-authenticated.

---

## 3. Existing Schema Audit (001–003)

### 3.1 Tables

| Table | Purpose | Relevant Columns |
| :--- | :--- | :--- |
| `public.users` | Account profile, one row per `auth.users` row | `username`, `avatar_url`, `wallet_address`, `equipped_loadout` JSONB, `seasonal_crest` |
| `public.ratings` | Four Elo ladders | `user_id`, `ladder`, `elo`, `peak_elo`, `games_played`, `wins`, `losses` |
| `public.tournaments` | Sabha Cups / sponsored lobbies | `cup_id_bytes32`, `status`, `payout_bps`, `bracket_state`, `oracle_signature`, `winners_roster`, `claimed_slots` |
| `public.tournament_entries` | Free-entry registration | `tournament_id`, `user_id`, `payout_wallet_address`, `seed`, `final_placement`, `payout_usdc` |
| `public.matches` | Canonical finished match | `seats` JSONB, `moves` JSONB, `sinhasana_claims` JSONB, `winner_user_id`, `transcript_hash`, `ladder`, `is_ranked` |
| `public.cosmetics_catalog` | Atelier catalog | `id`, `category`, prices, `asset_config`, `is_default`, `is_active` |
| `public.user_inventory` | Permanent cosmetic ownership | `user_id`, `cosmetic_id`, `acquired_via`, `payment_ref` |
| `public.payment_orders` | Idempotent checkout | `user_id`, `provider`, `external_order_id`, `tx_hash`, `status` |

### 3.2 Existing functions & triggers

| Object | Security | Notes |
| :--- | :--- | :--- |
| `public.handle_new_auth_user()` | `SECURITY DEFINER` | Seeds `public.users` + four `ratings` rows on `auth.users` insert |
| `public.equip_cosmetic(text)` | `SECURITY DEFINER` | Verifies ownership/default, atomically updates `equipped_loadout`; bundle-aware in 002 |
| `on_auth_user_created` trigger | — | Fires `handle_new_auth_user()` after `auth.users` insert |

### 3.3 Existing RLS

| Table | Policy behavior |
| :--- | :--- |
| `users` | public select; owner update limited by a `with check` comparing `equipped_loadout` and `seasonal_crest` to their current values |
| `ratings` | public select |
| `tournaments` | public select |
| `tournament_entries` | public select |
| `matches` | public select when `status = 'finished'` or the match is not ranked 4P rapid |
| `cosmetics_catalog` | public select where `is_active` |
| `user_inventory` | owner select |
| `payment_orders` | owner select |

**Gap:** no column-level `GRANT`s. Supabase's default privileges generally
grant broad table privileges to `anon`/`authenticated`; RLS filters rows, not
columns. The current `users` update policy is a workaround, not a column ACL.

### 3.4 Other schema observations

- `users.wallet_address` is `text unique`, case-sensitive.
- `matches.id` is a UUID; `match_participants` can safely reference it.
- Bots are identified only by the convention `playerId = 'bot-<seat>'`; there is
  no schema flag.
- There is no table for profile preferences, guest receipts, wallet nonces, or
  match participants.
- `matches.seats` JSONB shape (written by `syncMatchToSupabase`) is:
  `{ red: { userId, username, team, points, placement, eloDelta, forfeited }, ... }`.

---

## 4. Current Auth & Data Flow Audit

### 4.1 Browser identity

- `src/lib/supabase.ts` creates a Supabase client only when
  `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are present.
- There is **no sign-in/register UI yet** (P-05).
- `getOrCreateLocalIdentity()` stores a random `playerId` in `sessionStorage`
  under `pasa_player_identity_v2`.
- `AtelierStore` and `Tournaments` call `supabase.auth.getSession()`; if a
  session exists they send its access token, otherwise they send
  `Bearer local:<playerId>` for local preview.

### 4.2 Server REST authentication

- `authenticateBearerUser()` in `api/_lib/atelierStoreBackend.ts` verifies a
  token by calling `GET <SUPABASE_URL>/auth/v1/user` with the service-role key.
- When Supabase is not configured, it accepts `local:<id>` (dev-only fallback).
- This is a network round-trip per request and uses the service key for user
  verification. It works, but local JWKS verification is preferable.

### 4.3 WebSocket authentication

- `server.ts` accepts `wss://.../ws/room/<code>?...` with no authentication.
- `JOIN` accepts `playerId`, `username`, `elo`, `preferredSeat`, and `loadout`
  directly from the client.
- `entry.sockets` stores `{ playerId }` from the JOIN message and uses it for
  every subsequent action.
- **Risk:** a client can claim any `playerId` and therefore another player's
  seat, Elo, or history.

### 4.4 Match completion & Elo

- `PasaRoomCore` computes authoritative placements and `eloDeltas`.
- `syncMatchToSupabase()`:
  1. `POST /rest/v1/matches` with the full match JSON.
  2. For each non-bot ranked seat: `GET` the current rating row, compute the new
     Elo in Node, then `POST` an upsert with `Prefer: resolution=merge-duplicates`.
- This is **not transactional** and is vulnerable to lost updates under
  concurrent completions. It also has no idempotency marker beyond the
  `matches.id` upsert.

### 4.5 Wallet binding

- `POST /api/tournaments/register` accepts `walletAddress` from the request
  body and calls `db.updateUserWallet(userId, walletAddress)`.
- There is no signature proof; a caller can bind an arbitrary address to their
  account (subject only to JWT authentication).

### 4.6 Match history

- `GET /api/matches/:id` reads only the in-memory `finishedMatches` map.
- There is no `GET /api/matches?playerId=...` endpoint.
- `CommanderDrawer` explicitly labels cross-device history as pending.
- `src/utils/matchVerification.ts` stores up to 20 local summaries in
  `localStorage` (`pasa_local_match_history_v1`).

### 4.7 Preferences

- `autoRotateBoard` lives only in the Zustand store (default `true`).
- Audio mute lives only in the `sound.ts` module (in-memory).
- Onboarding completion is in `localStorage`.
- None of these sync across devices.

---

## 5. Migration 004 Design

File: `supabase/migrations/004_account_security_and_match_persistence.sql`

### 5.1 New tables

| Table | Key columns | Purpose |
| :--- | :--- | :--- |
| `user_preferences` | `user_id` PK → `users`, `auto_rotate_board`, `audio_muted`, `updated_at` | Cross-device preferences |
| `match_participants` | `match_id` → `matches`, `seat`, `user_id` → `users` (nullable), `guest_id`, `is_bot`, `username`, `team`, `placement`, `points`, `elo_before`, `elo_delta`, `elo_after`, `forfeited` | Normalized seats and per-player Elo |
| `guest_receipts` | `id`, `guest_id`, `user_id` (nullable), `match_ids uuid[]`, `payload_hash`, `expires_at`, `consumed_at`, `consumed_by` | Server-issued, single-use guest history receipts |
| `guest_claims` | `receipt_id` unique, `guest_id`, `user_id`, `match_ids`, `claimed_count`, `claimed_at` | Claim audit/idempotency |
| `wallet_link_nonces` | `nonce` PK, `user_id`, `address`, `message`, `chain_id`, `expires_at`, `consumed_at`, `signature_hash` | Single-use wallet binding challenge |
| `wallet_binding_audit` | `user_id`, `address`, `nonce`, `signature_hash`, `bound_at` | Wallet binding audit trail |

Additional objects:

- `public.try_uuid(text)` — safe legacy JSONB UUID parsing.
- `public.seed_user_preferences()` + `on_public_user_created_preferences`
  trigger — seeds preferences for every new `public.users` row.
- Best-effort backfill of `match_participants` from existing `matches.seats`.
- Guarded `lower(wallet_address)` unique index; skips with a `NOTICE` if
  case-variant duplicates already exist.

### 5.2 Identity rules for seats

`chk_match_participant_identity` requires at least one of:

- `is_bot = true`, or
- `user_id` references a real `public.users` row, or
- `guest_id` is a non-null opaque guest identifier.

This keeps foreign keys safe when a seat is a bot or an unauthenticated guest.

`uq_match_participants_match_user` (partial unique index on `match_id, user_id`
where `user_id is not null`) prevents one account occupying two seats in the
same match.

### 5.3 Atomic match completion

`public.complete_match(p_payload jsonb)`:

1. Validates `match.id` and a non-empty `participants` array.
2. Inserts the match with `ON CONFLICT (id) DO NOTHING`.
3. If the match already exists, returns
   `{ status: "already_completed", matchId }` without touching Elo.
4. Inserts normalized participant rows.
5. For each ranked, verified, non-bot participant:
   - Takes `pg_advisory_xact_lock(hash(user_id || ladder))` to serialize
     concurrent updates for the same rating row.
   - Reads the current Elo (default 1200 for a new ladder row).
   - Applies the authoritative `eloDelta` from the server payload.
   - Upserts `ratings` with incremented games/wins/losses and updated peak Elo.
   - Writes the actual `elo_before`/`elo_after` back to the participant row.
6. Updates `matches.winner_user_id` from `winnerSeat` when that seat is a
   verified account.
7. Returns counts.

The whole function runs in one transaction. A crash before commit leaves no
partial match/Elo state; a retry after commit is idempotent.

**Permissions:** revoke from `PUBLIC`; grant only to `service_role`.

### 5.4 Signed guest receipt claiming

Server flow (to be implemented in P-04 code, after migration approval):

1. Guest connects and receives a server-signed guest token
   `{ guestId, exp }`.
2. `POST /api/guest/receipt` (guest token) collects the guest's match ids from
   `match_participants` and inserts a `guest_receipts` row with a payload hash.
3. The server signs
   `{ v: 1, receiptId, guestId, matchIds, iat, exp }` with
   `GUEST_RECEIPT_SECRET` (HMAC-SHA256, base64url).
4. Later, an authenticated account calls `POST /api/profile/claim-guest` with
   the receipt. The server verifies the HMAC, expiry, and payload hash, then
   calls `claim_guest_matches(userId, receiptId)`.
5. The RPC locks the receipt row, verifies it is unconsumed/unexpired and
   belongs to the claimant, reassigns matching guest seats to the account, writes
   `guest_claims`, and marks the receipt consumed.

Claiming **attaches history only**; it does not retroactively replay Elo.
Replays return `already_claimed` with the original count.

### 5.5 Wallet signature binding

1. `POST /api/profile/wallet/nonce` (JWT) calls `issue_wallet_nonce(address,
   chainId)`. The RPC normalizes the address, rejects addresses already bound to
   another account, invalidates prior unconsumed nonces, and returns a
   human-readable message containing address, nonce, issued-at, and chain id.
2. The browser signs the exact message with the connected wallet (EIP-191).
3. `POST /api/profile/wallet/bind` (JWT) verifies the signature with
   `viem.verifyMessage`, then calls `consume_wallet_binding(userId, address,
   nonce, signatureHash)`.
4. The RPC locks the nonce, rejects reuse/expiry/cross-account addresses, writes
   `users.wallet_address` (normalized lowercase), and appends an audit row.

**Why the signature check is in Node:** PostgreSQL has no built-in secp256k1
signature recovery. The database enforces single-use nonce and uniqueness; the
server enforces cryptographic validity.

---

## 6. Security Model

### 6.1 Roles & trust boundaries

| Role | Trust | Use |
| :--- | :--- | :--- |
| `anon` | untrusted | Public catalog, finished/casual match read |
| `authenticated` | verified Supabase JWT | Own profile/preferences, own inventory, read public data |
| `service_role` | trusted server only | Match writes, Elo, receipts, wallet binding, admin reads |
| `postgres` | migration/owner | DDL and security-definer function owner |

`SUPABASE_SERVICE_ROLE_KEY` and `GUEST_RECEIPT_SECRET` never reach the browser.

### 6.2 Column-level grant matrix (after 004)

| Table | `anon` | `authenticated` | `service_role` |
| :--- | :--- | :--- | :--- |
| `users` | SELECT (id, username, avatar_url, equipped_loadout, seasonal_crest, created_at, updated_at) | same + UPDATE (username, avatar_url) | ALL |
| `ratings` | SELECT | SELECT | ALL |
| `matches` | SELECT (RLS) | SELECT (RLS) | ALL |
| `match_participants` | SELECT (RLS) | SELECT (RLS) | ALL |
| `tournaments` | SELECT | SELECT | ALL |
| `tournament_entries` | SELECT without `payout_wallet_address` | same | ALL |
| `cosmetics_catalog` | SELECT | SELECT | ALL |
| `user_inventory` | none | SELECT (RLS owner) | ALL |
| `payment_orders` | none | SELECT (RLS owner) | ALL |
| `user_preferences` | none | SELECT (RLS owner) | ALL |
| `guest_receipts` | none | none | ALL |
| `guest_claims` | none | none | ALL |
| `wallet_link_nonces` | none | none | ALL |
| `wallet_binding_audit` | none | none | ALL |

Notes:

- `users.wallet_address` is intentionally not client-selectable. The profile API
  returns it to its owner through the service role.
- `tournament_entries.payout_wallet_address` is intentionally not
  client-selectable. The API must redact it for non-owner/non-admin callers.
- `service_role` retains Supabase's default broad privileges and bypasses RLS.

### 6.3 RPC execute matrix

| Function | `anon` | `authenticated` | `service_role` |
| :--- | :--- | :--- | :--- |
| `update_profile(text,text,jsonb)` | no | yes | yes |
| `issue_wallet_nonce(text,int)` | no | yes | yes |
| `consume_wallet_binding(uuid,text,text,text)` | no | no | yes |
| `complete_match(jsonb)` | no | no | yes |
| `claim_guest_matches(uuid,uuid)` | no | no | yes |
| `equip_cosmetic(text)` (existing) | no | yes | yes |
| `try_uuid(text)` | no | no | owner only |

### 6.4 RLS matrix for new tables

| Table | Policy |
| :--- | :--- |
| `user_preferences` | owner select (`auth.uid() = user_id`) |
| `match_participants` | select when parent match is finished/casual, or the row belongs to the current account |
| `guest_receipts` | no policy (deny; service role only) |
| `guest_claims` | no policy (deny; service role only) |
| `wallet_link_nonces` | no policy (deny; service role only) |
| `wallet_binding_audit` | no policy (deny; service role only) |

### 6.5 Threat model highlights

| Threat | Mitigation |
| :--- | :--- |
| Client spoofs another player in WS `JOIN` | JWT/guest ticket binds `sub`/`guestId`; server ignores client `playerId` |
| Client writes Elo, placements, or scores | No client write grants; `complete_match` is service-role only |
| Client tampers with loadout/crest/wallet | No column grants; security-definer RPCs validate |
| Wallet address stolen/replayed | EIP-191 signature + single-use 10-minute nonce + unique address + audit |
| Guest receipt forgery | HMAC-SHA256 with server-only secret; constant-time compare |
| Guest receipt replay/double claim | `guest_receipts.consumed_at` + unique `guest_claims.receipt_id` |
| Concurrent match completions lose Elo | Single transaction + advisory lock + idempotent match insert |
| Service key leaks to browser | Only `VITE_SUPABASE_URL` + publishable key are client-side |
| Enumeration of guest ids | Long random guest ids, short expiry, rate limiting |
| Public wallet exposure | Wallet columns revoked from client roles; API redaction |

---

## 7. Verified Supabase JWT Authentication Design

### 7.1 REST

Recommended verification (replaces the per-request `/auth/v1/user` round-trip):

1. Read `Authorization: Bearer <access_token>`.
2. Fetch and cache the project JWKS:
   `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`.
3. Select the key by `kid`; verify the JWT signature (ES256/RS256) with a
   maintained library (for example `jose`).
4. Validate:
   - `iss === "https://<project-ref>.supabase.co/auth/v1"`
   - `aud === "authenticated"`
   - `role === "authenticated"`
   - `exp > now` and `nbf <= now` (with a small clock skew)
   - non-empty `sub`
5. Set `req.auth = { userId: sub, role, email, sessionId }`.
6. On failure: `401` with `WWW-Authenticate: Bearer`.
7. If the JWKS endpoint is temporarily unreachable, fail closed with `503`
   (or use the existing `/auth/v1/user` call as a bounded fallback; never trust
   an unverified token).

Legacy HS256 projects: verify with `SUPABASE_JWT_SECRET` and the same claim
checks. Reject `alg: none` and algorithm confusion.

**Identity rule:** every endpoint derives the player id from the verified `sub`.
A body or query `playerId` is only accepted when it equals `sub` (or the caller
is an explicitly authorized admin). Never trust client scores, placements, or
Elo deltas.

### 7.2 WebSocket

Browsers cannot set custom headers on `WebSocket`. Two viable designs:

**A. Short-lived WS ticket (recommended)**

1. Client calls `POST /api/ws-ticket` with the REST Bearer JWT.
2. Server returns a 60-second, single-use HMAC ticket
   `{ v: 1, sub, roomCode, exp, jti }` (or `{ guestId }` for guests).
3. Client connects to `wss://host/ws/room/<code>?ticket=<ticket>`.
4. On upgrade, the server verifies the ticket before accepting the socket and
   binds `socket.playerId = sub` (or `socket.guestId`).
5. `JOIN` no longer supplies identity. If it includes `playerId`, the server
   rejects a mismatch.

Benefits: tokens do not appear in long-lived URLs or application logs beyond the
initial upgrade line; tickets are room-scoped and single-use.

**B. First-frame AUTH**

1. Client connects, then sends `{ type: "AUTH", accessToken }` within 5 seconds.
2. The server verifies the JWT and binds the socket identity.
3. Any other frame before `AUTH` is rejected; `JOIN` is accepted only after a
   verified identity.

Either design must:

- Reject unauthenticated `JOIN` in ranked rooms.
- Allow guests only in `custom`/casual rooms; issue a server-signed guest token.
- Assign bots server-side only; never accept a client-supplied bot flag.
- On token expiry, close with code `4001` (`auth_expired`) so the client can
  refresh with `supabase.auth.refreshSession()` and reconnect.
- Use `4003` (`auth_forbidden`) for ranked guest attempts or seat mismatch.
- Preserve a disconnected seat only for the same `sub`/guest id within the
  existing 45-second grace window.
- Rate-limit failed auth attempts (for example 10/minute/IP).

---

## 8. API Contracts (proposed)

All authenticated endpoints use `Authorization: Bearer <supabase_access_token>`.
Errors use `{ "error": "human-readable message", "code": "STABLE_CODE" }`.

### 8.1 `GET /api/profile`

Response `200`:

```json
{
  "profile": {
    "id": "uuid",
    "username": "Senapati_Rao",
    "avatarUrl": null,
    "walletAddress": "0x...",
    "seasonalCrest": "none",
    "equippedLoadout": {
      "boardTheme": "classic_sandstone",
      "stickSkin": "carved_ivory",
      "pieceSet": "traditional_carved",
      "flourish": "classic",
      "soundPack": "classic",
      "avatarFrame": "none"
    },
    "preferences": { "autoRotateBoard": true, "audioMuted": false },
    "createdAt": "2026-12-05T00:00:00Z",
    "updatedAt": "2026-12-05T00:00:00Z"
  },
  "ratings": [
    {
      "ladder": "classic_dice_2v2",
      "elo": 1200,
      "peakElo": 1200,
      "gamesPlayed": 0,
      "wins": 0,
      "losses": 0
    }
  ]
}
```

Errors: `401` missing/invalid JWT.

### 8.2 `PATCH /api/profile`

Request (all fields optional):

```json
{
  "username": "NewCallsign",
  "avatarUrl": "https://example.com/avatar.png",
  "preferences": { "autoRotateBoard": false, "audioMuted": true }
}
```

Response `200`: the same shape as `GET /api/profile`.

Validation:

- username: 3–24 chars, `[A-Za-z0-9 _.-]`, unique.
- avatarUrl: ≤ 2048 chars.
- preferences: only `autoRotateBoard` and `audioMuted` are accepted.
- Errors: `400 INVALID_USERNAME`, `409 USERNAME_TAKEN`, `401 UNAUTHORIZED`.

Implementation: verify JWT, then call `update_profile(...)` as the service role.

### 8.3 `POST /api/profile/wallet/nonce`

Request:

```json
{ "address": "0x1234...", "chainId": 8453 }
```

Response `200`:

```json
{
  "nonce": "32-hex-chars",
  "message": "Pasa Wallet Binding\n\nAddress: ...\nNonce: ...\nIssued At: ...\nChain ID: 8453",
  "chainId": 8453,
  "expiresAt": "2026-12-05T00:10:00Z"
}
```

Errors: `400 INVALID_ADDRESS`, `400 UNSUPPORTED_CHAIN`,
`409 WALLET_ALREADY_BOUND`.

### 8.4 `POST /api/profile/wallet/bind`

Request:

```json
{
  "address": "0x1234...",
  "nonce": "32-hex-chars",
  "signature": "0x..."
}
```

Server steps:

1. Verify JWT.
2. Load the nonce row for this user + address.
3. `viem.verifyMessage({ address, message: row.message, signature })`.
4. Call `consume_wallet_binding(userId, address, nonce, keccak256(signature))`.

Response `200`: `{ "ok": true, "walletAddress": "0x..." }`.

Errors: `400 INVALID_SIGNATURE`, `400 NONCE_EXPIRED`, `409 WALLET_ALREADY_BOUND`,
`409 NONCE_ALREADY_USED`.

### 8.5 `POST /api/guest/session`

Creates a server-signed guest identity for casual play. No Supabase user is
created, so `auth.users` and foreign keys stay clean.

Response `200`:

```json
{ "guestId": "opaque-random-id", "token": "signed-guest-token", "expiresAt": "..." }
```

The token is HMAC-signed with `GUEST_RECEIPT_SECRET` (or a dedicated guest
secret) and is accepted only for casual/custom rooms.

### 8.6 `POST /api/guest/receipt`

Auth: guest token.

Response `200`:

```json
{
  "receipt": "base64url(payload).base64url(hmac)",
  "expiresAt": "2026-12-05T00:15:00Z",
  "matchCount": 3
}
```

Errors: `401 INVALID_GUEST`, `404 NO_GUEST_MATCHES`, `503 GUEST_CLAIMING_DISABLED`
when `GUEST_RECEIPT_SECRET` is unset.

### 8.7 `POST /api/profile/claim-guest`

Auth: Supabase JWT.

Request: `{ "receipt": "base64url(payload).base64url(hmac)" }`

Server steps:

1. Verify JWT.
2. Verify the receipt HMAC, version, expiry, and payload hash.
3. Call `claim_guest_matches(userId, receiptId)`.

Response `200`:

```json
{ "ok": true, "claimedMatches": 3, "alreadyClaimed": false }
```

Errors: `400 INVALID_RECEIPT`, `400 RECEIPT_EXPIRED`,
`409 RECEIPT_ALREADY_CLAIMED`, `403 RECEIPT_OTHER_ACCOUNT`.

### 8.8 `GET /api/matches?playerId=<uuid>&limit=20&before=<cursor>`

Auth: Supabase JWT. `playerId` must equal the token `sub` unless the caller has
an explicit admin role.

Query:

- default `limit` 20, max 50.
- order by `matches.finished_at desc, matches.id desc`.
- join `match_participants` on `match_id` where `user_id = sub`.
- return the caller's participant row plus all participants for the match when
  the match is publicly visible; otherwise return only the caller's row.

Response `200`:

```json
{
  "matches": [
    {
      "id": "uuid",
      "roomCode": "ABC123",
      "ruleEngine": "classic_dice",
      "queueType": "4p_rapid",
      "ladder": "classic_dice_ffa",
      "isRanked": true,
      "status": "finished",
      "terminationReason": "last_raja_standing",
      "winningTeam": null,
      "transcriptHash": "0x...",
      "transcriptVerified": false,
      "startedAt": "2026-12-05T00:00:00Z",
      "finishedAt": "2026-12-05T00:10:00Z",
      "myParticipant": {
        "seat": "red",
        "placement": 1,
        "points": 42,
        "eloBefore": 1200,
        "eloDelta": 16,
        "eloAfter": 1216,
        "forfeited": false
      },
      "participants": [
        {
          "seat": "red",
          "userId": "uuid",
          "username": "Senapati_Rao",
          "team": "red_yellow",
          "placement": 1,
          "points": 42,
          "eloDelta": 16,
          "forfeited": false,
          "isBot": false
        }
      ]
    }
  ],
  "nextCursor": "base64(finishedAt|id) or null"
}
```

`transcriptVerified` is `false` until the deterministic transcript recomputation
is implemented and exposed (P-06/P-08). Do not label a hash "verified" without
recomputation (DEC-05).

Errors: `400 INVALID_PLAYER_ID`, `403 PLAYER_ID_MISMATCH`, `401 UNAUTHORIZED`.

### 8.9 Existing endpoint changes required later

- `POST /api/tournaments/register`: derive the wallet from the verified profile,
  not from the request body. Reject or ignore `walletAddress`.
- `GET /api/tournaments` and `GET /api/tournaments/:id`: redact
  `payout_wallet_address` for non-owner/non-admin callers.
- `GET /api/matches/:id`: add participants and `transcriptVerified`; restrict
  live ranked FFA details to participants.
- `POST /api/matchmaker/enqueue`: derive `playerId`/`username` from the verified
  JWT, not the body; use server-side Elo.
- `server.ts` WS upgrade: verify the ticket/JWT before accepting the socket; bind
  identity; ignore client-supplied identity in `JOIN`.

These are P-04 implementation tasks **after** migration review/approval, and are
not part of this draft.

---

## 9. Apply Plan (not executed)

### 9.1 Preflight (after the project is restored)

Read-only remote inspection (results for the fresh `pasa-dev` project):

```sql
-- Applied migration history
select version, name, inserted_at
from supabase_migrations.schema_migrations
order by version;

-- Actual columns/types
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
order by table_name, ordinal_position;

-- Existing RLS policies
select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- Current grants
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
order by table_name, grantee, privilege_type;

-- Duplicate / case-variant wallet addresses
select lower(wallet_address) as wallet, count(*)
from public.users
where wallet_address is not null
group by lower(wallet_address)
having count(*) > 1;
```

**Observed (2026-12-05):** no `supabase_migrations.schema_migrations` table, no
`public` tables, no policies, no grants, and `auth.users` is empty. There is no
drift because there is no schema yet; the whole chain `001 → 004` is the first
apply.

### 9.2 Apply order on the fresh project

Because the project is empty, apply in strict order:

1. `001_competitive_schema.sql` — base tables, triggers, RLS, seed ratings.
2. `002_atelier_seed.sql` — bundle-aware `equip_cosmetic` + catalog seed.
3. `003_tournament_claims.sql` — oracle signature, winners, claimed slots.
4. `004_account_security_and_match_persistence.sql` — P-04 additions.

Each step should be applied as a recorded migration, then verified before the
next. Prefer a Supabase development branch first if branch cost is acceptable;
otherwise the empty `pasa-dev` is itself a safe first-apply target.

### 9.3 Staging first

1. Apply the chain to a Supabase development branch or a disposable staging database.
2. Run `supabase db lint` (or `forge`-equivalent SQL linting) and the Supabase
   security/performance advisors.
3. Run RPC smoke tests: profile update, wallet nonce/bind/replay, match
   completion/idempotency, guest claim/replay.
4. Confirm `anon`/`authenticated` cannot select wallet columns or execute
   service-role RPCs.

### 9.3 Then `pasa-dev`

Apply with the reviewed migration only after owner approval. Do **not** run
`supabase db reset` against the remote project.

### 9.4 Rollback outline

The migration is additive. A rollback would, in reverse order:

1. Revoke the new RPC grants.
2. Drop `claim_guest_matches`, `complete_match`, `consume_wallet_binding`,
   `issue_wallet_nonce`, `update_profile`.
3. Drop the new triggers/functions (`seed_user_preferences`, `try_uuid`).
4. Drop the new tables.
5. Restore the previous grants if any were tightened during the apply window.

Rollback is destructive for new account/preferences/receipt data; export those
tables first if any real data exists.

---

## 10. Verification Performed

| Check | Result |
| :--- | :--- |
| SQL syntax via `libpg_query` (`pgsql-parser`) | **PASS** |
| Full 001 → 004 chain applied in PGlite (WASM Postgres) | **PASS** |
| Preferences trigger seeds rows for new accounts | **PASS** |
| Existing ratings seeded four ladders per account | **PASS** |
| `update_profile` updates username/avatar/preferences | **PASS** |
| `authenticated` cannot select `users.wallet_address` | **PASS** (permission denied) |
| `authenticated` cannot update `users.wallet_address` | **PASS** (permission denied) |
| `authenticated` cannot read `wallet_link_nonces` | **PASS** (permission denied) |
| `authenticated` cannot execute `complete_match` | **PASS** (permission denied) |
| Wallet nonce issuance + binding + normalization | **PASS** |
| Wallet nonce replay rejected | **PASS** |
| Match completion inserts match, participants, ratings | **PASS** |
| Only verified non-bot participants receive Elo | **PASS** |
| Match completion retry is idempotent | **PASS** |
| Guest receipt claim reassigns history | **PASS** |
| Guest receipt replay is idempotent | **PASS** |
| Remote migration applied | **NO — intentionally not applied** |
| Remote schema inspected | **YES — project active and empty (no migrations/tables/users)** |

The PGlite harness lives outside the repository and is not a substitute for a
real Supabase staging apply.

### Postgres best-practice review

The draft was re-audited against Supabase's Postgres/RLS guidance after loading
the `supabase-postgres-best-practices` and `supabase` skills:

- `auth.uid()` in per-row RLS predicates is wrapped as `(select auth.uid())` to
  use a single initplan evaluation instead of one call per row.
- Policies target roles with `TO authenticated` / `TO anon` (no deprecated
  `auth.role()` checks).
- Every `SECURITY DEFINER` function has an explicit `search_path`, is revoked
  from `PUBLIC`, and is granted only to the intended role. The two
  user-callable RPCs (`update_profile`, `issue_wallet_nonce`) assert
  `auth.uid()`; the rest are `service_role`-only.
- No views are introduced, so the `security_invoker` view trap does not apply.
- New tables have explicit `GRANT`s (Data API exposure is not assumed) and RLS
  is enabled on every new table; tables with no client policy deny by default.
- Indexes cover the new access paths: `match_participants(match_id)`,
  `(user_id, created_at desc)` partial, `(guest_id)` partial, and the unique
  `(match_id, user_id)` guard.

Re-running the full PGlite chain and behavioral suite after these edits still
passes 20/20.

---

## 11. Blockers & Owner Decisions Needed

1. **`pasa-dev` is empty.** The connected project `cgwjoywdhjzgobawrrdx` is
   active but has no migration history and no tables. Migrations `001`–`003`
   have never been applied there. The full chain `001 → 004` must be applied in
   order. Do not assume any prior schema exists.
2. **Project ref confirmed.** The MCP is now bound to `cgwjoywdhjzgobawrrdx`
   (`https://cgwjoywdhjzgobawrrdx.supabase.co`) and re-authenticated.
3. **Fill `.env` directly.** `VITE_SUPABASE_URL` and `SUPABASE_URL` are
   pre-filled with the project URL (not secret). Paste
   `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and a generated
   `GUEST_RECEIPT_SECRET` (`openssl rand -hex 32`) directly into `.env`. Do not
   paste secrets in chat.
4. **Remote schema history.** Once the project is active, run the preflight SQL
   in §9.1 (or let the agent run read-only MCP queries) before approving 004.
5. **Guest Elo policy.** Proposed: claiming attaches history only and does not
   retroactively apply Elo. Confirm.
6. **Public wallet visibility.** Proposed: remove client `SELECT` on
   `users.wallet_address` and `tournament_entries.payout_wallet_address`; serve
   them only through owner/admin API responses. Confirm this does not break a
   planned P-05/P-06 screen.
7. **Auth providers.** P-05 decides email magic-link vs OAuth vs both. P-04 only
   verifies whatever tokens Supabase issues.
8. **Anonymous sign-ins.** Proposed: do **not** create Supabase anonymous users
   for guests; use server-signed guest tokens. This keeps `auth.users` and FKs
   clean. Confirm.
9. **Branch name collision.** `work/local-foundation/supabase-auth` cannot exist
   while `work/local-foundation` is a ref (Git cannot have both a file and a
   directory at the same ref path). This task uses
   `work/local-foundation-supabase-auth`, consistent with the P-03 rename.
10. **Migration execution test.** No local Postgres/Docker is installed; PGlite
    was used for validation. A real staging apply is still required.
11. **Server wiring.** `syncMatchToSupabase`, WS auth, and the profile/match APIs
    still use the old paths. They must be updated to call the new RPCs only
    after the migration is approved and applied.

---

## 12. Next Action

1. Owner reviews this document and migration `004`, and confirms the three
   decisions in §11.
2. Owner fills the remaining `.env` keys (`VITE_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `GUEST_RECEIPT_SECRET`).
3. Owner approves the first apply to the empty `pasa-dev` project.
4. Apply the chain `001 → 004` in order (optionally on a development branch
   first), running advisors and the RPC smoke tests after each step.
5. Then implement the server-side JWT/WS auth, `complete_match` wiring, guest
   receipt endpoints, and profile/match-history APIs.
6. P-05 and P-06 consume the contracts in §8.
