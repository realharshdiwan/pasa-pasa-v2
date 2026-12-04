import type { IncomingMessage, ServerResponse } from 'node:http'
import { createPublicClient, decodeEventLog, http, parseAbiItem } from 'viem'
import { base } from 'viem/chains'
import {
  BASE_USDC_CONTRACT,
  authenticateBearerUser,
  getAtelierDb,
  type AtelierDbAdapter,
} from '../_lib/atelierStoreBackend.ts'

const ERC20_TRANSFER_EVENT = parseAbiItem(
  'event Transfer(address indexed from, address indexed to, uint256 value)',
)

export interface MinimalReceiptLog {
  address: string
  data: `0x${string}`
  topics: readonly [`0x${string}`, ...`0x${string}`[]] | readonly `0x${string}`[]
}

export interface MinimalTransactionReceipt {
  status: 'success' | 'reverted' | string
  logs: MinimalReceiptLog[]
}

export interface BasePublicClientLike {
  getTransactionReceipt(params: { hash: `0x${string}` }): Promise<MinimalTransactionReceipt>
}

export interface CryptoWebhookBody {
  orderId?: string
  txHash?: string
}

function getDefaultBaseClient(rpcUrl?: string): BasePublicClientLike {
  const client = createPublicClient({
    chain: base,
    transport: http(rpcUrl || process.env.BASE_RPC_URL || 'https://mainnet.base.org'),
  })
  return {
    async getTransactionReceipt({ hash }) {
      const receipt = await client.getTransactionReceipt({ hash })
      return {
        status: receipt.status,
        logs: receipt.logs.map((l) => ({
          address: l.address,
          data: l.data,
          topics: l.topics,
        })),
      }
    },
  }
}

export async function processCryptoWebhook(params: {
  body: CryptoWebhookBody
  authHeader?: string
  db?: AtelierDbAdapter
  publicClient?: BasePublicClientLike
  treasuryAddress?: string
  usdcContractAddress?: string
  env?: {
    SUPABASE_URL?: string
    SUPABASE_SERVICE_ROLE_KEY?: string
    PLATFORM_TREASURY_ADDRESS?: string
    BASE_RPC_URL?: string
  }
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  const env = params.env ?? process.env
  const db = params.db ?? getAtelierDb(env)
  const treasury = (params.treasuryAddress ?? env.PLATFORM_TREASURY_ADDRESS ?? '').toLowerCase()
  const usdcContract = (params.usdcContractAddress ?? BASE_USDC_CONTRACT).toLowerCase()

  const orderId = typeof params.body?.orderId === 'string' ? params.body.orderId.trim() : ''
  const txHashRaw = typeof params.body?.txHash === 'string' ? params.body.txHash.trim() : ''

  if (!orderId || !/^0x[a-fA-F0-9]{64}$/.test(txHashRaw)) {
    return { status: 400, payload: { error: 'Valid orderId and 32-byte txHash are required.' } }
  }
  const txHash = txHashRaw.toLowerCase() as `0x${string}`

  const order = await db.getOrderById(orderId)
  if (!order) {
    return { status: 404, payload: { error: 'Payment order not found.' } }
  }
  if (order.provider !== 'base_usdc') {
    return { status: 400, payload: { error: 'Order provider mismatch.' } }
  }

  // Enforce ownership when an authenticated caller header is required/present
  if (params.authHeader) {
    const caller = await authenticateBearerUser(params.authHeader, env)
    if (!caller || caller.id !== order.user_id) {
      return { status: 403, payload: { error: 'Forbidden: order belongs to another user.' } }
    }
  }

  // Idempotent replay for the same order + txHash
  if (order.status === 'settled') {
    if (order.tx_hash?.toLowerCase() === txHash) {
      return {
        status: 200,
        payload: {
          ok: true,
          idempotentReplay: true,
          orderId: order.id,
          cosmeticId: order.cosmetic_id,
          txHash,
        },
      }
    }
    return { status: 409, payload: { error: 'Order already settled with a different transaction.' } }
  }

  // Reject any txHash previously used on another order or inventory item
  const alreadyUsed = await db.isTxHashOrPaymentRefUsed(txHash)
  if (alreadyUsed) {
    return { status: 409, payload: { error: 'Transaction hash has already been redeemed.' } }
  }

  if (!/^0x[a-fA-F0-9]{40}$/.test(treasury)) {
    return { status: 500, payload: { error: 'Platform treasury address is not configured.' } }
  }

  const client = params.publicClient ?? getDefaultBaseClient(env.BASE_RPC_URL)
  let receipt: MinimalTransactionReceipt
  try {
    receipt = await client.getTransactionReceipt({ hash: txHash })
  } catch {
    return { status: 400, payload: { error: 'Transaction receipt not found on Base RPC.' } }
  }

  if (receipt.status !== 'success') {
    return { status: 400, payload: { error: 'On-chain transaction reverted or did not succeed.' } }
  }

  const requiredAmount = BigInt(order.amount)
  let matchingTransferFound = false

  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== usdcContract) continue
    if (!log.topics || log.topics.length === 0) continue
    try {
      const decoded = decodeEventLog({
        abi: [ERC20_TRANSFER_EVENT],
        data: log.data,
        topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
      })
      if (
        decoded.eventName === 'Transfer' &&
        decoded.args.to.toLowerCase() === treasury &&
        decoded.args.value >= requiredAmount
      ) {
        matchingTransferFound = true
        break
      }
    } catch {
      // Ignore non-Transfer logs from the USDC contract
    }
  }

  if (!matchingTransferFound) {
    return {
      status: 400,
      payload: {
        error: 'No valid Base USDC Transfer log to treasury matching required amount.',
      },
    }
  }

  const settledNow = await db.markOrderSettledIfPending({ orderId: order.id, txHash })
  if (!settledNow) {
    return {
      status: 200,
      payload: {
        ok: true,
        idempotentReplay: true,
        orderId: order.id,
        cosmeticId: order.cosmetic_id,
        txHash,
      },
    }
  }

  await db.grantInventory({
    user_id: order.user_id,
    cosmetic_id: order.cosmetic_id,
    acquired_via: 'base_usdc',
    payment_ref: txHash,
  })

  return {
    status: 200,
    payload: {
      ok: true,
      settled: true,
      orderId: order.id,
      cosmeticId: order.cosmetic_id,
      txHash,
    },
  }
}

export default async function handler(
  req: IncomingMessage & { body?: CryptoWebhookBody },
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    res.statusCode = 405
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: 'Method not allowed' }))
    return
  }

  let body: CryptoWebhookBody = req.body ?? {}
  if (!req.body) {
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as CryptoWebhookBody
    } catch {
      body = {}
    }
  }

  const result = await processCryptoWebhook({
    body,
    authHeader: req.headers.authorization,
  })
  res.statusCode = result.status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(result.payload))
}
