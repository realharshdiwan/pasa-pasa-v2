import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  BASE_CHAIN_ID,
  BASE_USDC_CONTRACT,
  authenticateBearerUser,
  getAtelierDb,
  type AtelierDbAdapter,
} from '../_lib/atelierStoreBackend.ts'

export interface CreateOrderRequestBody {
  cosmeticId?: string
  provider?: 'razorpay' | 'base_usdc'
}

export interface CreateOrderEnv {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  RAZORPAY_KEY_ID?: string
  RAZORPAY_KEY_SECRET?: string
  PLATFORM_TREASURY_ADDRESS?: string
}

export async function processCreateOrder(params: {
  authHeader: string | undefined
  body: CreateOrderRequestBody
  db?: AtelierDbAdapter
  env?: CreateOrderEnv
  fetchImpl?: typeof fetch
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  const env = params.env ?? process.env
  const db = params.db ?? getAtelierDb(env)
  const fetchFn = params.fetchImpl ?? fetch

  const user = await authenticateBearerUser(params.authHeader, env)
  if (!user) {
    return { status: 401, payload: { error: 'Unauthorized: valid Supabase JWT required.' } }
  }

  const cosmeticId = typeof params.body?.cosmeticId === 'string' ? params.body.cosmeticId.trim() : ''
  const provider = params.body?.provider

  if (!cosmeticId || (provider !== 'razorpay' && provider !== 'base_usdc')) {
    return { status: 400, payload: { error: 'cosmeticId and valid provider are required.' } }
  }

  const item = await db.getCatalogItem(cosmeticId)
  if (!item || !item.isActive || item.isDefault) {
    return { status: 404, payload: { error: 'Purchasable cosmetic item not found.' } }
  }

  const alreadyOwned = await db.isOwned(user.id, cosmeticId)
  if (alreadyOwned) {
    return { status: 409, payload: { error: 'Cosmetic item is already owned in your Atelier inventory.' } }
  }

  if (provider === 'razorpay') {
    if (item.priceInrPaise <= 0) {
      return { status: 400, payload: { error: 'Item has no INR price configured.' } }
    }

    let externalOrderId = `order_dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`
    const rzpKeyId = env.RAZORPAY_KEY_ID
    const rzpKeySecret = env.RAZORPAY_KEY_SECRET

    if (rzpKeyId && rzpKeySecret) {
      const basicAuth = Buffer.from(`${rzpKeyId}:${rzpKeySecret}`).toString('base64')
      const rzpRes = await fetchFn('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${basicAuth}`,
        },
        body: JSON.stringify({
          amount: item.priceInrPaise,
          currency: 'INR',
          receipt: `pasa_${cosmeticId}_${Date.now()}`.slice(0, 40),
          notes: {
            userId: user.id,
            cosmeticId,
          },
        }),
      })
      if (!rzpRes.ok) {
        return { status: 502, payload: { error: 'Failed to create Razorpay order.' } }
      }
      const rzpOrder = (await rzpRes.json()) as { id: string }
      externalOrderId = rzpOrder.id
    }

    const saved = await db.createPendingOrder({
      userId: user.id,
      cosmeticId,
      provider: 'razorpay',
      externalOrderId,
      amount: item.priceInrPaise,
      currency: 'INR',
    })

    return {
      status: 200,
      payload: {
        orderId: saved.id,
        externalOrderId,
        amount: item.priceInrPaise,
        currency: 'INR',
        keyId: rzpKeyId || null,
        itemName: item.name,
      },
    }
  }

  // Base USDC direct non-custodial transfer order
  if (item.priceUsdcMicro <= 0) {
    return { status: 400, payload: { error: 'Item has no USDC price configured.' } }
  }

  const treasuryAddress = env.PLATFORM_TREASURY_ADDRESS
  if (!treasuryAddress && env.SUPABASE_URL) {
    return { status: 500, payload: { error: 'Platform treasury address is not configured.' } }
  }

  const externalOrderId = `usdc_${crypto.randomUUID()}`
  const saved = await db.createPendingOrder({
    userId: user.id,
    cosmeticId,
    provider: 'base_usdc',
    externalOrderId,
    amount: item.priceUsdcMicro,
    currency: 'USDC',
  })

  return {
    status: 200,
    payload: {
      orderId: saved.id,
      externalOrderId,
      treasuryAddress: treasuryAddress || '0x000000000000000000000000000000000000dEaD',
      usdcContract: BASE_USDC_CONTRACT,
      amountMicro: item.priceUsdcMicro,
      chainId: BASE_CHAIN_ID,
      itemName: item.name,
    },
  }
}

// Vercel Serverless Function entrypoint
export default async function handler(
  req: IncomingMessage & { body?: CreateOrderRequestBody },
  res: ServerResponse & { status?: (code: number) => typeof res; json?: (data: unknown) => void },
): Promise<void> {
  if (req.method !== 'POST') {
    res.statusCode = 405
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: 'Method not allowed' }))
    return
  }

  const chunks: Buffer[] = []
  let body: CreateOrderRequestBody = req.body ?? {}
  if (!req.body) {
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as CreateOrderRequestBody
    } catch {
      body = {}
    }
  }

  const result = await processCreateOrder({
    authHeader: req.headers.authorization,
    body,
  })
  res.statusCode = result.status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(result.payload))
}
