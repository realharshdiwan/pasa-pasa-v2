import type { Hex, TransactionReceipt } from 'viem'
import {
  createBasePublicClientForEnv,
  decodePrizeClaimedFromReceipt,
  getEscrowAddressFromEnv,
  getTournamentDb,
  type TournamentDbAdapter,
  type TournamentEnvConfig,
} from '../_lib/tournamentBackend.ts'

export async function processConfirmClaim(params: {
  body: {
    tournamentId?: string
    slotIndex?: number
    txHash?: string
  }
  db?: TournamentDbAdapter
  env?: TournamentEnvConfig
  getReceipt?: (hash: Hex) => Promise<Pick<TransactionReceipt, 'status' | 'logs'>>
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  const env = params.env ?? process.env
  const db = params.db ?? getTournamentDb(env)
  const { tournamentId, slotIndex, txHash } = params.body ?? {}

  if (!tournamentId || typeof slotIndex !== 'number' || !txHash || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return {
      status: 400,
      payload: { error: 'tournamentId, numeric slotIndex, and valid Base txHash are required.' },
    }
  }

  const found = await db.getTournament(tournamentId)
  if (!found) {
    return { status: 404, payload: { error: 'Tournament not found.' } }
  }
  const { tournament } = found

  if (slotIndex < 0 || slotIndex >= tournament.payout_bps.length) {
    return { status: 400, payload: { error: 'Invalid payout slot index.' } }
  }

  const escrowAddress = getEscrowAddressFromEnv(env)
  let receipt: Pick<TransactionReceipt, 'status' | 'logs'>
  try {
    if (params.getReceipt) {
      receipt = await params.getReceipt(txHash as Hex)
    } else {
      const client = createBasePublicClientForEnv(env)
      receipt = await client.getTransactionReceipt({ hash: txHash as Hex })
    }
  } catch {
    return { status: 400, payload: { error: 'Unable to fetch Base transaction receipt yet.' } }
  }

  const claimed = decodePrizeClaimedFromReceipt({
    receipt,
    expectedEscrowAddress: escrowAddress,
  })
  if (!claimed) {
    return {
      status: 400,
      payload: { error: 'Transaction did not emit a valid PasaEscrow PrizeClaimed event.' },
    }
  }

  if (
    claimed.cupId.toLowerCase() !== tournament.cup_id_bytes32.toLowerCase() ||
    claimed.slotIndex !== slotIndex
  ) {
    return {
      status: 400,
      payload: { error: 'PrizeClaimed event cupId or slotIndex does not match this claim.' },
    }
  }

  const rosterSlot = tournament.winners_roster?.[slotIndex]
  if (
    rosterSlot &&
    rosterSlot.walletAddress.toLowerCase() !== claimed.winner.toLowerCase()
  ) {
    return {
      status: 400,
      payload: { error: 'PrizeClaimed recipient does not match the attested slot winner.' },
    }
  }

  const nextClaimed = Array.from(new Set([...(tournament.claimed_slots ?? []), slotIndex])).sort(
    (a, b) => a - b,
  )
  const allClaimed = nextClaimed.length >= tournament.payout_bps.length

  const updated = await db.updateTournament(tournament.id, {
    claimed_slots: nextClaimed,
    settlement_tx_hash: txHash.toLowerCase(),
    status: allClaimed ? 'settled' : 'settling',
    settled_at: allClaimed ? new Date().toISOString() : tournament.settled_at,
  })

  return {
    status: 200,
    payload: {
      ok: true,
      claimedSlots: nextClaimed,
      allClaimed,
      tournament: updated,
    },
  }
}
