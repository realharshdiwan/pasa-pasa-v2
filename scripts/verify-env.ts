import 'dotenv/config'
import { createPublicClient, http, isAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base, baseSepolia } from 'viem/chains'

interface CheckResult {
  name: string
  status: 'PASS' | 'WARN' | 'FAIL'
  detail: string
}

async function runPreflight(): Promise<void> {
  const results: CheckResult[] = []

  const checkVar = (name: string, requiredForProd: boolean): string | undefined => {
    const val = process.env[name]?.trim()
    if (val) {
      results.push({ name, status: 'PASS', detail: 'Configured' })
      return val
    }
    results.push({
      name,
      status: requiredForProd ? 'WARN' : 'PASS',
      detail: requiredForProd ? 'Unset (local fallback active)' : 'Optional',
    })
    return undefined
  }

  checkVar('VITE_SUPABASE_URL', true)
  checkVar('VITE_SUPABASE_ANON_KEY', true)
  checkVar('SUPABASE_URL', true)
  checkVar('SUPABASE_SERVICE_ROLE_KEY', true)
  checkVar('VITE_WS_URL', true)
  checkVar('INTERNAL_ORACLE_SECRET', true)

  const oraclePk = process.env.ORACLE_PRIVATE_KEY?.trim()
  if (oraclePk) {
    if (/^0x[0-9a-fA-F]{64}$/.test(oraclePk)) {
      const account = privateKeyToAccount(oraclePk as `0x${string}`)
      results.push({
        name: 'ORACLE_PRIVATE_KEY',
        status: 'PASS',
        detail: `Signer ${account.address}`,
      })
    } else {
      results.push({
        name: 'ORACLE_PRIVATE_KEY',
        status: 'FAIL',
        detail: 'Must be 32-byte 0x-prefixed hex private key',
      })
    }
  } else {
    results.push({
      name: 'ORACLE_PRIVATE_KEY',
      status: 'WARN',
      detail: 'Unset (EIP-712 attest endpoint disabled until configured)',
    })
  }

  const treasury = process.env.PLATFORM_TREASURY_ADDRESS?.trim()
  if (treasury && !isAddress(treasury)) {
    results.push({
      name: 'PLATFORM_TREASURY_ADDRESS',
      status: 'FAIL',
      detail: 'Invalid EVM address',
    })
  } else {
    results.push({
      name: 'PLATFORM_TREASURY_ADDRESS',
      status: treasury ? 'PASS' : 'WARN',
      detail: treasury ? treasury : 'Unset (required for Base USDC checkout)',
    })
  }

  const chainId = Number(process.env.VITE_BASE_CHAIN_ID || 84532)
  const chain = chainId === 8453 ? base : baseSepolia
  const rpcUrl =
    process.env.BASE_RPC_URL?.trim() ||
    process.env.VITE_BASE_RPC_URL?.trim() ||
    (chainId === 8453 ? 'https://mainnet.base.org' : 'https://sepolia.base.org')

  const escrowAddr =
    process.env.PASA_ESCROW_ADDRESS?.trim() ||
    process.env.VITE_PASA_ESCROW_ADDRESS?.trim()

  if (escrowAddr) {
    if (!isAddress(escrowAddr)) {
      results.push({
        name: 'PASA_ESCROW_ADDRESS',
        status: 'FAIL',
        detail: 'Invalid contract address',
      })
    } else {
      try {
        const client = createPublicClient({ chain, transport: http(rpcUrl) })
        const code = await client.getCode({ address: escrowAddr })
        results.push({
          name: 'PASA_ESCROW_ADDRESS',
          status: code && code !== '0x' ? 'PASS' : 'FAIL',
          detail:
            code && code !== '0x'
              ? `Verified bytecode on ${chain.name} (${escrowAddr})`
              : `No bytecode found at ${escrowAddr} on ${chain.name}`,
        })
      } catch (err) {
        results.push({
          name: 'PASA_ESCROW_ADDRESS',
          status: 'WARN',
          detail: `Configured (${escrowAddr}), RPC unreachable: ${err instanceof Error ? err.message : 'network'}`,
        })
      }
    }
  } else {
    results.push({
      name: 'PASA_ESCROW_ADDRESS',
      status: 'WARN',
      detail: `Unset (deploy contracts/src/PasaEscrow.sol to ${chain.name})`,
    })
  }

  console.log('\nPasa Production Preflight Check\n' + '='.repeat(40))
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}: ${r.detail}`)
  }

  const hasFail = results.some((r) => r.status === 'FAIL')
  if (hasFail) {
    process.exitCode = 1
  }
}

void runPreflight()
