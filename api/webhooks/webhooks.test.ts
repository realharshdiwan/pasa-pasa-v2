import crypto from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { encodeAbiParameters, encodeEventTopics, parseAbiItem } from 'viem'
import {
  BASE_USDC_CONTRACT,
  InMemoryAtelierDb,
} from '../_lib/atelierStoreBackend.ts'
import { processCreateOrder } from '../store/create-order.ts'
import { processRazorpayWebhook } from './razorpay.ts'
import { processCryptoWebhook, type BasePublicClientLike } from './crypto.ts'
import { PasaRoomCore } from '../../workers/game-server/src/roomCore.ts'

const TRANSFER_ABI = parseAbiItem(
  'event Transfer(address indexed from, address indexed to, uint256 value)',
)

const TREASURY = '0x1111111111111111111111111111111111111111' as const
const BUYER = '0x2222222222222222222222222222222222222222' as const
const WRONG_RECIPIENT = '0x3333333333333333333333333333333333333333' as const
const FAKE_TOKEN = '0x4444444444444444444444444444444444444444' as const
const WEBHOOK_SECRET = 'rzp_test_secret_pasa_atelier'

function buildTransferLog(params: {
  tokenAddress: string
  from: `0x${string}`
  to: `0x${string}`
  value: bigint
}) {
  const topics = encodeEventTopics({
    abi: [TRANSFER_ABI],
    eventName: 'Transfer',
    args: { from: params.from, to: params.to },
  })
  const data = encodeAbiParameters([{ type: 'uint256' }], [params.value])
  return {
    address: params.tokenAddress,
    topics: topics as [`0x${string}`, ...`0x${string}`[]],
    data,
  }
}

function signRazorpayBody(raw: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(raw).digest('hex')
}

describe('Pasa Atelier Checkout & Idempotent Webhooks', () => {
  it('rejects invalid Razorpay webhook signatures and refuses unverified grants', async () => {
    const db = new InMemoryAtelierDb()
    const created = await processCreateOrder({
      authHeader: 'Bearer local:user-1',
      body: { cosmeticId: 'obsidian_brass', provider: 'razorpay' },
      db,
    })
    expect(created.status).toBe(200)
    const externalOrderId = created.payload.externalOrderId as string

    const rawBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_bad_sig_001',
            order_id: externalOrderId,
            amount: 14900,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    })

    const badSigRes = await processRazorpayWebhook({
      rawBody,
      signature: 'deadbeef0000',
      db,
      webhookSecret: WEBHOOK_SECRET,
    })
    expect(badSigRes.status).toBe(401)
    expect(await db.isOwned('user-1', 'obsidian_brass')).toBe(false)
  })

  it('settles Razorpay payment.captured and guarantees duplicate webhook idempotency', async () => {
    const db = new InMemoryAtelierDb()
    const created = await processCreateOrder({
      authHeader: 'Bearer local:user-rzp',
      body: { cosmeticId: 'gilded_royal', provider: 'razorpay' },
      db,
    })
    expect(created.status).toBe(200)
    const externalOrderId = created.payload.externalOrderId as string

    // Underpaid attempt is rejected
    const underpaidBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_underpaid',
            order_id: externalOrderId,
            amount: 10000,
          },
        },
      },
    })
    const underpaidRes = await processRazorpayWebhook({
      rawBody: underpaidBody,
      signature: signRazorpayBody(underpaidBody, WEBHOOK_SECRET),
      db,
      webhookSecret: WEBHOOK_SECRET,
    })
    expect(underpaidRes.status).toBe(400)
    expect(await db.isOwned('user-rzp', 'gilded_royal')).toBe(false)

    // Valid full capture settles order and grants inventory
    const validBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_valid_999',
            order_id: externalOrderId,
            amount: 24900,
          },
        },
      },
    })
    const validSig = signRazorpayBody(validBody, WEBHOOK_SECRET)

    const first = await processRazorpayWebhook({
      rawBody: validBody,
      signature: validSig,
      db,
      webhookSecret: WEBHOOK_SECRET,
    })
    expect(first.status).toBe(200)
    expect(first.payload.settled).toBe(true)
    expect(await db.isOwned('user-rzp', 'gilded_royal')).toBe(true)

    // Duplicate webhook replay returns 200 idempotentReplay without error or duplicate grant
    const replay = await processRazorpayWebhook({
      rawBody: validBody,
      signature: validSig,
      db,
      webhookSecret: WEBHOOK_SECRET,
    })
    expect(replay.status).toBe(200)
    expect(replay.payload.idempotentReplay).toBe(true)

    // Attempting to purchase an already-owned item is blocked
    const dupOrder = await processCreateOrder({
      authHeader: 'Bearer local:user-rzp',
      body: { cosmeticId: 'gilded_royal', provider: 'razorpay' },
      db,
    })
    expect(dupOrder.status).toBe(409)
  })

  it('rejects wrong Base USDC contract, wrong recipient, insufficient amount, and reverted txs', async () => {
    const db = new InMemoryAtelierDb()
    const created = await processCreateOrder({
      authHeader: 'Bearer local:user-usdc-1',
      body: { cosmeticId: 'obsidian_brass', provider: 'base_usdc' },
      db,
      env: { PLATFORM_TREASURY_ADDRESS: TREASURY },
    })
    expect(created.status).toBe(200)
    const orderId = created.payload.orderId as string
    const txHash = ('0x' + 'a'.repeat(64)) as `0x${string}`

    // 1. Reverted tx rejected
    const revertedClient: BasePublicClientLike = {
      async getTransactionReceipt() {
        return {
          status: 'reverted',
          logs: [
            buildTransferLog({
              tokenAddress: BASE_USDC_CONTRACT,
              from: BUYER,
              to: TREASURY,
              value: 2_000_000n,
            }),
          ],
        }
      },
    }
    const r1 = await processCryptoWebhook({
      body: { orderId, txHash },
      db,
      publicClient: revertedClient,
      treasuryAddress: TREASURY,
    })
    expect(r1.status).toBe(400)

    // 2. Spoofed ERC-20 token contract rejected
    const fakeTokenClient: BasePublicClientLike = {
      async getTransactionReceipt() {
        return {
          status: 'success',
          logs: [
            buildTransferLog({
              tokenAddress: FAKE_TOKEN,
              from: BUYER,
              to: TREASURY,
              value: 2_000_000n,
            }),
          ],
        }
      },
    }
    const r2 = await processCryptoWebhook({
      body: { orderId, txHash },
      db,
      publicClient: fakeTokenClient,
      treasuryAddress: TREASURY,
    })
    expect(r2.status).toBe(400)

    // 3. Wrong recipient address rejected
    const wrongToClient: BasePublicClientLike = {
      async getTransactionReceipt() {
        return {
          status: 'success',
          logs: [
            buildTransferLog({
              tokenAddress: BASE_USDC_CONTRACT,
              from: BUYER,
              to: WRONG_RECIPIENT,
              value: 2_000_000n,
            }),
          ],
        }
      },
    }
    const r3 = await processCryptoWebhook({
      body: { orderId, txHash },
      db,
      publicClient: wrongToClient,
      treasuryAddress: TREASURY,
    })
    expect(r3.status).toBe(400)

    // 4. Insufficient micro-USDC amount rejected (needs 2_000_000)
    const shortAmountClient: BasePublicClientLike = {
      async getTransactionReceipt() {
        return {
          status: 'success',
          logs: [
            buildTransferLog({
              tokenAddress: BASE_USDC_CONTRACT,
              from: BUYER,
              to: TREASURY,
              value: 1_999_999n,
            }),
          ],
        }
      },
    }
    const r4 = await processCryptoWebhook({
      body: { orderId, txHash },
      db,
      publicClient: shortAmountClient,
      treasuryAddress: TREASURY,
    })
    expect(r4.status).toBe(400)
    expect(await db.isOwned('user-usdc-1', 'obsidian_brass')).toBe(false)
  })

  it('verifies Base USDC Transfer log and blocks cross-order txHash replay', async () => {
    const db = new InMemoryAtelierDb()
    const order1 = await processCreateOrder({
      authHeader: 'Bearer local:user-usdc-2',
      body: { cosmeticId: 'brushed_brass', provider: 'base_usdc' },
      db,
      env: { PLATFORM_TREASURY_ADDRESS: TREASURY },
    })
    const order2 = await processCreateOrder({
      authHeader: 'Bearer local:user-usdc-3',
      body: { cosmeticId: 'vrihannauka_wave', provider: 'base_usdc' },
      db,
      env: { PLATFORM_TREASURY_ADDRESS: TREASURY },
    })

    const txHash = ('0x' + 'b'.repeat(64)) as `0x${string}`
    const validClient: BasePublicClientLike = {
      async getTransactionReceipt() {
        return {
          status: 'success',
          logs: [
            buildTransferLog({
              tokenAddress: BASE_USDC_CONTRACT,
              from: BUYER,
              to: TREASURY,
              value: 1_250_000n,
            }),
          ],
        }
      },
    }

    const first = await processCryptoWebhook({
      body: { orderId: order1.payload.orderId as string, txHash },
      authHeader: 'Bearer local:user-usdc-2',
      db,
      publicClient: validClient,
      treasuryAddress: TREASURY,
    })
    expect(first.status).toBe(200)
    expect(first.payload.settled).toBe(true)
    expect(await db.isOwned('user-usdc-2', 'brushed_brass')).toBe(true)

    // Same order + same txHash is idempotent
    const sameOrderReplay = await processCryptoWebhook({
      body: { orderId: order1.payload.orderId as string, txHash },
      authHeader: 'Bearer local:user-usdc-2',
      db,
      publicClient: validClient,
      treasuryAddress: TREASURY,
    })
    expect(sameOrderReplay.status).toBe(200)
    expect(sameOrderReplay.payload.idempotentReplay).toBe(true)

    // Different order attempting to reuse the same txHash is rejected (409)
    const crossOrderReplay = await processCryptoWebhook({
      body: { orderId: order2.payload.orderId as string, txHash },
      authHeader: 'Bearer local:user-usdc-3',
      db,
      publicClient: validClient,
      treasuryAddress: TREASURY,
    })
    expect(crossOrderReplay.status).toBe(409)
    expect(await db.isOwned('user-usdc-3', 'vrihannauka_wave')).toBe(false)
  })

  it('masks opponent cosmetic loadouts in ranked 4p_rapid while exposing them in 2v2_alliance', () => {
    const ffaRoom = new PasaRoomCore({
      matchId: 'm-ffa',
      roomCode: 'FFA111',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
      isRanked: true,
      timeControlType: 'fischer_5_3',
    })
    ffaRoom.assignPlayerToSeat({
      playerId: 'p1',
      username: 'Alice',
      loadout: { pieceSet: 'gilded_royal' },
    })
    expect(ffaRoom.getPublicParticipants().red.loadout).toBeUndefined()

    const allianceRoom = new PasaRoomCore({
      matchId: 'm-2v2',
      roomCode: 'TWO222',
      ruleEngine: 'sabha_diceless',
      queueType: '2v2_alliance',
      isRanked: true,
      timeControlType: 'fischer_5_3',
    })
    allianceRoom.assignPlayerToSeat({
      playerId: 'p1',
      username: 'Alice',
      loadout: { pieceSet: 'gilded_royal' },
    })
    expect(allianceRoom.getPublicParticipants().red.loadout?.pieceSet).toBe('gilded_royal')
  })
})
