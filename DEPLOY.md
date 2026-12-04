# Pasa Production Deployment Runbook ($0-Infra Stack)

This runbook deploys **Pasa** across **Supabase Free Tier**, **Base Sepolia / Base Mainnet**, **Cloudflare Workers + Durable Objects**, and **Vercel Hobby** without paid SaaS relays or custodial wallets.

---

## 1. Supabase Free Tier (Database, Auth, RLS, RPC)

1. Create a free Supabase project and run the three SQL migrations in order via the SQL Editor or Supabase CLI:
   - `supabase/migrations/001_competitive_schema.sql`
   - `supabase/migrations/002_atelier_seed.sql`
   - `supabase/migrations/003_tournament_claims.sql`
2. Confirm in **Authentication -> Providers** that email/OAuth sign-in is enabled. Every new user automatically receives a `public.users` row and four `1200` Elo `ratings` rows via `handle_new_auth_user()`.
3. Confirm `equip_cosmetic(p_cosmetic_id)` and `chk_funded_cups_diceless_only` (`total_prize_usdc = 0 or rule_engine = 'sabha_diceless'`) are active.

---

## 2. Smart Contract Deployment on Base (`PasaEscrow.sol`)

### Run Contract Tests Locally
```bash
forge test -vv --root contracts
```

### Deploy to Base Sepolia (Testnet)
```bash
export DEPLOYER_PRIVATE_KEY="0x..."
export ORACLE_SIGNER_ADDRESS="0x..."      # Public address matching ORACLE_PRIVATE_KEY
export PLATFORM_TREASURY_ADDRESS="0x..."
export BASE_SEPOLIA_RPC_URL="https://sepolia.base.org"
export BASESCAN_API_KEY="..."

forge script contracts/script/DeployPasaEscrow.s.sol:DeployPasaEscrow \
  --root contracts \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" \
  --broadcast \
  --verify
```

### Deploy to Base Mainnet (`8453`)
```bash
export BASE_RPC_URL="https://mainnet.base.org"

forge script contracts/script/DeployPasaEscrow.s.sol:DeployPasaEscrow \
  --root contracts \
  --rpc-url "$BASE_RPC_URL" \
  --broadcast \
  --verify
```

Record the deployed `PasaEscrow` address into `VITE_PASA_ESCROW_ADDRESS` and `PASA_ESCROW_ADDRESS`.

---

## 3. Cloudflare Workers + Durable Objects (`workers/game-server`)

1. Authenticate Wrangler and deploy the authoritative `GameRoomDO` + `MatchmakerDO`:
   ```bash
   npx wrangler deploy --config workers/game-server/wrangler.toml
   ```
2. Set Worker secrets (never stored in `wrangler.toml`):
   ```bash
   npx wrangler secret put SUPABASE_URL --config workers/game-server/wrangler.toml
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config workers/game-server/wrangler.toml
   npx wrangler secret put INTERNAL_ORACLE_SECRET --config workers/game-server/wrangler.toml
   ```
3. Copy the Worker HTTPS/WSS origin into `VITE_WS_URL` (e.g. `wss://pasa-game-server.<subdomain>.workers.dev`).

---

## 4. Vercel Hobby Frontend & API Routes

Configure these environment variables in Vercel Project Settings:

### Public Client Variables (`VITE_*`)
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_WS_URL`
- `VITE_BASE_CHAIN_ID` (`84532` for Base Sepolia, `8453` for Base Mainnet)
- `VITE_BASE_RPC_URL`
- `VITE_USDC_ADDRESS` (`0x036CbD53842c5426634e7929541eC2318f3dCF7e` Sepolia / `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` Mainnet)
- `VITE_PASA_ESCROW_ADDRESS`

### Server-Only Secrets (Never prefix with `VITE_`)
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `PLATFORM_TREASURY_ADDRESS`
- `ORACLE_PRIVATE_KEY` (must match `PasaEscrow.oracleSigner()`)
- `INTERNAL_ORACLE_SECRET` (high-entropy random 32-byte hex secret)
- `PASA_ESCROW_ADDRESS`
- `BASE_RPC_URL`

---

## 5. Final Preflight Verification

```bash
npm test
npm run build
npx tsx scripts/verify-env.ts
```
