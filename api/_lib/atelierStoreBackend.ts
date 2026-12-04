import { ATELIER_CATALOG, type CatalogItem } from '../../src/utils/cosmetics.ts'

export const BASE_USDC_CONTRACT = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as const
export const BASE_CHAIN_ID = 8453

export interface PaymentOrderRecord {
  id: string
  user_id: string
  cosmetic_id: string
  provider: 'razorpay' | 'base_usdc'
  external_order_id: string
  tx_hash: string | null
  amount: number
  currency: 'INR' | 'USDC'
  status: 'pending' | 'settled' | 'failed'
  created_at: string
  settled_at: string | null
}

export interface InventoryRecord {
  user_id: string
  cosmetic_id: string
  acquired_via: 'default' | 'razorpay' | 'base_usdc' | 'seasonal_reward'
  payment_ref: string
}

export interface AtelierDbAdapter {
  getCatalogItem(cosmeticId: string): Promise<CatalogItem | null>
  isOwned(userId: string, cosmeticId: string): Promise<boolean>
  getOwnedIds(userId: string): Promise<string[]>
  createPendingOrder(order: {
    userId: string
    cosmeticId: string
    provider: 'razorpay' | 'base_usdc'
    externalOrderId: string
    amount: number
    currency: 'INR' | 'USDC'
  }): Promise<PaymentOrderRecord>
  getOrderById(orderId: string): Promise<PaymentOrderRecord | null>
  getOrderByExternalId(externalOrderId: string): Promise<PaymentOrderRecord | null>
  isTxHashOrPaymentRefUsed(ref: string): Promise<boolean>
  markOrderSettledIfPending(params: {
    orderId: string
    txHash?: string | null
  }): Promise<boolean>
  grantInventory(record: InventoryRecord): Promise<void>
}

export interface SupabaseEnvConfig {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
}

export function createSupabaseAtelierDb(env: SupabaseEnvConfig): AtelierDbAdapter {
  const baseUrl = (env.SUPABASE_URL || '').replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || ''

  const headers = (extra?: Record<string, string>) => ({
    'Content-Type': 'application/json',
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    ...extra,
  })

  return {
    async getCatalogItem(cosmeticId) {
      const res = await fetch(
        `${baseUrl}/rest/v1/cosmetics_catalog?id=eq.${encodeURIComponent(cosmeticId)}&is_active=eq.true&select=*`,
        { headers: headers() },
      )
      if (!res.ok) return null
      const rows = (await res.json()) as Array<{
        id: string
        category: CatalogItem['category']
        name: string
        description: string
        price_inr_paise: number
        price_usdc_micro: number
        asset_config?: { bundleCategories?: CatalogItem['category'][] }
        is_default: boolean
        is_active: boolean
      }>
      const row = rows[0]
      if (!row) return null
      return {
        id: row.id,
        category: row.category,
        bundleCategories: row.asset_config?.bundleCategories,
        name: row.name,
        description: row.description,
        priceInrPaise: Number(row.price_inr_paise),
        priceUsdcMicro: Number(row.price_usdc_micro),
        isDefault: Boolean(row.is_default),
        isActive: Boolean(row.is_active),
      }
    },

    async isOwned(userId, cosmeticId) {
      const res = await fetch(
        `${baseUrl}/rest/v1/user_inventory?user_id=eq.${encodeURIComponent(userId)}&cosmetic_id=eq.${encodeURIComponent(cosmeticId)}&select=id&limit=1`,
        { headers: headers() },
      )
      if (!res.ok) return false
      const rows = (await res.json()) as Array<{ id: string }>
      return rows.length > 0
    },

    async getOwnedIds(userId) {
      const res = await fetch(
        `${baseUrl}/rest/v1/user_inventory?user_id=eq.${encodeURIComponent(userId)}&select=cosmetic_id`,
        { headers: headers() },
      )
      if (!res.ok) return []
      const rows = (await res.json()) as Array<{ cosmetic_id: string }>
      return rows.map((r) => r.cosmetic_id)
    },

    async createPendingOrder(input) {
      const res = await fetch(`${baseUrl}/rest/v1/payment_orders`, {
        method: 'POST',
        headers: headers({ Prefer: 'return=representation' }),
        body: JSON.stringify({
          user_id: input.userId,
          cosmetic_id: input.cosmeticId,
          provider: input.provider,
          external_order_id: input.externalOrderId,
          amount: input.amount,
          currency: input.currency,
          status: 'pending',
        }),
      })
      if (!res.ok) {
        throw new Error(`Failed to persist payment order (${res.status})`)
      }
      const rows = (await res.json()) as PaymentOrderRecord[]
      return rows[0]
    },

    async getOrderById(orderId) {
      const res = await fetch(
        `${baseUrl}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`,
        { headers: headers() },
      )
      if (!res.ok) return null
      const rows = (await res.json()) as PaymentOrderRecord[]
      return rows[0] ?? null
    },

    async getOrderByExternalId(externalOrderId) {
      const res = await fetch(
        `${baseUrl}/rest/v1/payment_orders?external_order_id=eq.${encodeURIComponent(externalOrderId)}&select=*&limit=1`,
        { headers: headers() },
      )
      if (!res.ok) return null
      const rows = (await res.json()) as PaymentOrderRecord[]
      return rows[0] ?? null
    },

    async isTxHashOrPaymentRefUsed(ref) {
      const normalized = ref.toLowerCase()
      const [orderRes, invRes] = await Promise.all([
        fetch(
          `${baseUrl}/rest/v1/payment_orders?tx_hash=ilike.${encodeURIComponent(normalized)}&select=id&limit=1`,
          { headers: headers() },
        ),
        fetch(
          `${baseUrl}/rest/v1/user_inventory?payment_ref=ilike.${encodeURIComponent(normalized)}&select=id&limit=1`,
          { headers: headers() },
        ),
      ])
      const orders = orderRes.ok ? ((await orderRes.json()) as unknown[]) : []
      const inv = invRes.ok ? ((await invRes.json()) as unknown[]) : []
      return orders.length > 0 || inv.length > 0
    },

    async markOrderSettledIfPending({ orderId, txHash }) {
      const patchBody: Record<string, unknown> = {
        status: 'settled',
        settled_at: new Date().toISOString(),
      }
      if (txHash) patchBody.tx_hash = txHash.toLowerCase()
      const res = await fetch(
        `${baseUrl}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}&status=eq.pending`,
        {
          method: 'PATCH',
          headers: headers({ Prefer: 'return=representation' }),
          body: JSON.stringify(patchBody),
        },
      )
      if (!res.ok) return false
      const rows = (await res.json()) as PaymentOrderRecord[]
      return rows.length > 0
    },

    async grantInventory(record) {
      const res = await fetch(`${baseUrl}/rest/v1/user_inventory`, {
        method: 'POST',
        headers: headers({ Prefer: 'resolution=ignore-duplicates' }),
        body: JSON.stringify({
          user_id: record.user_id,
          cosmetic_id: record.cosmetic_id,
          acquired_via: record.acquired_via,
          payment_ref: record.payment_ref,
        }),
      })
      if (!res.ok) {
        throw new Error(`Failed to grant inventory (${res.status})`)
      }
    },
  }
}

export class InMemoryAtelierDb implements AtelierDbAdapter {
  public orders = new Map<string, PaymentOrderRecord>()
  public ordersByExternal = new Map<string, PaymentOrderRecord>()
  public inventory = new Map<string, Set<string>>()
  public usedRefs = new Set<string>()

  async getCatalogItem(cosmeticId: string): Promise<CatalogItem | null> {
    return ATELIER_CATALOG.find((c) => c.id === cosmeticId && c.isActive) ?? null
  }

  async isOwned(userId: string, cosmeticId: string): Promise<boolean> {
    return this.inventory.get(userId)?.has(cosmeticId) ?? false
  }

  async getOwnedIds(userId: string): Promise<string[]> {
    return Array.from(this.inventory.get(userId) ?? [])
  }

  async createPendingOrder(input: {
    userId: string
    cosmeticId: string
    provider: 'razorpay' | 'base_usdc'
    externalOrderId: string
    amount: number
    currency: 'INR' | 'USDC'
  }): Promise<PaymentOrderRecord> {
    const id = crypto.randomUUID()
    const row: PaymentOrderRecord = {
      id,
      user_id: input.userId,
      cosmetic_id: input.cosmeticId,
      provider: input.provider,
      external_order_id: input.externalOrderId,
      tx_hash: null,
      amount: input.amount,
      currency: input.currency,
      status: 'pending',
      created_at: new Date().toISOString(),
      settled_at: null,
    }
    this.orders.set(id, row)
    this.ordersByExternal.set(input.externalOrderId, row)
    return row
  }

  async getOrderById(orderId: string): Promise<PaymentOrderRecord | null> {
    return this.orders.get(orderId) ?? null
  }

  async getOrderByExternalId(externalOrderId: string): Promise<PaymentOrderRecord | null> {
    return this.ordersByExternal.get(externalOrderId) ?? null
  }

  async isTxHashOrPaymentRefUsed(ref: string): Promise<boolean> {
    return this.usedRefs.has(ref.toLowerCase())
  }

  async markOrderSettledIfPending(params: {
    orderId: string
    txHash?: string | null
  }): Promise<boolean> {
    const row = this.orders.get(params.orderId)
    if (!row || row.status !== 'pending') return false
    row.status = 'settled'
    row.settled_at = new Date().toISOString()
    if (params.txHash) {
      const normalized = params.txHash.toLowerCase()
      row.tx_hash = normalized
      this.usedRefs.add(normalized)
    }
    return true
  }

  async grantInventory(record: InventoryRecord): Promise<void> {
    const set = this.inventory.get(record.user_id) ?? new Set<string>()
    set.add(record.cosmetic_id)
    this.inventory.set(record.user_id, set)
    if (record.payment_ref) {
      this.usedRefs.add(record.payment_ref.toLowerCase())
    }
  }
}

const singletonDevDb = new InMemoryAtelierDb()

export function getAtelierDb(env: SupabaseEnvConfig = process.env): AtelierDbAdapter {
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    return createSupabaseAtelierDb(env)
  }
  return singletonDevDb
}

export async function authenticateBearerUser(
  authHeader: string | undefined,
  env: SupabaseEnvConfig = process.env,
): Promise<{ id: string; isLocalPreview: boolean } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null
  const token = authHeader.slice('Bearer '.length).trim()
  if (!token) return null

  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const baseUrl = env.SUPABASE_URL.replace(/\/$/, '')
    const res = await fetch(`${baseUrl}/auth/v1/user`, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${token}`,
      },
    })
    if (!res.ok) return null
    const user = (await res.json()) as { id?: string }
    return user?.id ? { id: user.id, isLocalPreview: false } : null
  }

  // Dev preview fallback when Supabase secrets are not yet configured
  if (token.startsWith('local:') && token.length > 6) {
    return { id: token.slice(6), isLocalPreview: true }
  }
  return null
}
