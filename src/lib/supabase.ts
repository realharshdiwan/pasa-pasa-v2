import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null

export interface LocalPlayerIdentity {
  playerId: string
  username: string
  elo: number
}

const IDENTITY_KEY = 'pasa_player_identity_v2'

export function getOrCreateLocalIdentity(): LocalPlayerIdentity {
  try {
    const raw = sessionStorage.getItem(IDENTITY_KEY)
    if (raw) {
      return JSON.parse(raw) as LocalPlayerIdentity
    }
  } catch {
    // Ignore storage restriction
  }
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase()
  const identity: LocalPlayerIdentity = {
    playerId: crypto.randomUUID(),
    username: `Senapati_${suffix}`,
    elo: 1200,
  }
  try {
    sessionStorage.setItem(IDENTITY_KEY, JSON.stringify(identity))
  } catch {
    // Ignore storage restriction
  }
  return identity
}

export function saveLocalIdentity(identity: LocalPlayerIdentity): void {
  try {
    sessionStorage.setItem(IDENTITY_KEY, JSON.stringify(identity))
  } catch {
    // Ignore
  }
}
