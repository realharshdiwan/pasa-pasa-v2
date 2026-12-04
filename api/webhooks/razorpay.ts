import crypto from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { getAtelierDb, type AtelierDbAdapter } from '../_lib/atelierStoreBackend.ts'

export interface RazorpayWebhookPayload {
  event?: string
  payload?: {
    payment?: {
      entity?: {
        id?: string
        order_id?: string
        amount?: number
        currency?: string
        status?: string
      }
    }
  }
}

export function verifyRazorpaySignature(
  rawBody: string | Buffer,
  signature: string | undefined,
  secret: string | undefined,
): boolean {
  if (!signature || !secret) return false
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  const expectedBuf = Buffer.from(expectedHex, 'utf8')
  const actualBuf = Buffer.from(signature.trim(), 'utf8')
  if (expectedBuf.length !== actualBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, actualBuf)
}

export async function processRazorpayWebhook(params: {
  rawBody: string | Buffer
  signature: string | undefined
  db?: AtelierDbAdapter
  webhookSecret?: string
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  const secret = params.webhookSecret ?? process.env.RAZORPAY_WEBHOOK_SECRET
  const db = params.db ?? getAtelierDb()

  if (!verifyRazorpaySignature(params.rawBody, params.signature, secret)) {
    return { status: 401, payload: { error: 'Invalid Razorpay webhook signature.' } }
  }

  let parsed: RazorpayWebhookPayload
  try {
    const rawStr = Buffer.isBuffer(params.rawBody)
      ? params.rawBody.toString('utf8')
      : params.rawBody
    parsed = JSON.parse(rawStr) as RazorpayWebhookPayload
  } catch {
    return { status: 400, payload: { error: 'Malformed webhook JSON payload.' } }
  }

  if (parsed.event !== 'payment.captured') {
    return { status: 200, payload: { ok: true, ignored: true, event: parsed.event ?? null } }
  }

  const payment = parsed.payload?.payment?.entity
  const externalOrderId = payment?.order_id
  const paymentId = payment?.id
  const paidAmount = Number(payment?.amount ?? 0)

  if (!externalOrderId || !paymentId) {
    return { status: 400, payload: { error: 'Missing order_id or payment id in payload.' } }
  }

  const order = await db.getOrderByExternalId(externalOrderId)
  if (!order) {
    return { status: 404, payload: { error: 'Payment order not found.' } }
  }

  if (order.provider !== 'razorpay') {
    return { status: 400, payload: { error: 'Order provider mismatch.' } }
  }

  if (paidAmount < order.amount) {
    return { status: 400, payload: { error: 'Captured amount is below order total.' } }
  }

  // Idempotent replay check before mutating
  if (order.status === 'settled') {
    return {
      status: 200,
      payload: {
        ok: true,
        idempotentReplay: true,
        orderId: order.id,
        cosmeticId: order.cosmetic_id,
      },
    }
  }

  const settledNow = await db.markOrderSettledIfPending({ orderId: order.id })
  if (!settledNow) {
    return {
      status: 200,
      payload: {
        ok: true,
        idempotentReplay: true,
        orderId: order.id,
        cosmeticId: order.cosmetic_id,
      },
    }
  }

  await db.grantInventory({
    user_id: order.user_id,
    cosmetic_id: order.cosmetic_id,
    acquired_via: 'razorpay',
    payment_ref: paymentId,
  })

  return {
    status: 200,
    payload: {
      ok: true,
      settled: true,
      orderId: order.id,
      cosmeticId: order.cosmetic_id,
      paymentId,
    },
  }
}

// Vercel Serverless Function entrypoint (disable automatic body parsing when configuring Vercel raw body)
export const config = {
  api: {
    bodyParser: false,
  },
}

export default async function handler(
  req: IncomingMessage & { rawBody?: Buffer },
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    res.statusCode = 405
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: 'Method not allowed' }))
    return
  }

  let rawBody: Buffer
  if (req.rawBody) {
    rawBody = req.rawBody
  } else {
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
    rawBody = Buffer.concat(chunks)
  }

  const sigHeader = req.headers['x-razorpay-signature']
  const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader

  const result = await processRazorpayWebhook({
    rawBody,
    signature,
  })
  res.statusCode = result.status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(result.payload))
}
