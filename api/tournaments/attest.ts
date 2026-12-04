import { isAddress, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { ATTEST_CHAIN_FALLBACK_ESCROW } from '../_lib/tournamentSeeds.ts'
import {
  getTournamentDb,
  getEscrowAddressFromEnv,
  verifyTimingSafeSecret,
  type TournamentDbAdapter,
  type TournamentEnvConfig,
} from '../_lib/tournamentBackend.ts'
import {
  SETTLE_CUP_EIP712_TYPES,
  getActiveBaseChainId,
} from '../../src/utils/pasaEscrow.ts'
import type { WinnerSlotRecord } from '../../workers/game-server/src/tournamentBracket.ts'

export async function processAttestCup(params: {
  secretHeader?: string
  body: {
    tournamentId?: string
    finalTranscriptHash?: string
    winners?: string[]
    winnersRoster?: WinnerSlotRecord[]
  }
  db?: TournamentDbAdapter
  env?: TournamentEnvConfig
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  const env = params.env ?? process.env
  if (!verifyTimingSafeSecret(params.secretHeader, env.INTERNAL_ORACLE_SECRET)) {
    return { status: 401, payload: { error: 'Unauthorized oracle attestation request.' } }
  }

  const oracleKey = env.ORACLE_PRIVATE_KEY
  if (!oracleKey || !/^0x[0-9a-fA-F]{64}$/.test(oracleKey)) {
    return { status: 503, payload: { error: 'ORACLE_PRIVATE_KEY is not configured.' } }
  }

  const { tournamentId, finalTranscriptHash, winners } = params.body ?? {}
  if (!tournamentId || !finalTranscriptHash || !Array.isArray(winners)) {
    return {
      status: 400,
      payload: { error: 'tournamentId, finalTranscriptHash, and winners[] are required.' },
    }
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(finalTranscriptHash)) {
    return { status: 400, payload: { error: 'finalTranscriptHash must be 32-byte hex.' } }
  }

  const db = params.db ?? getTournamentDb(env)
  const found = await db.getTournament(tournamentId)
  if (!found) {
    return { status: 404, payload: { error: 'Tournament not found.' } }
  }
  const { tournament } = found

  if (winners.length !== tournament.payout_bps.length) {
    return {
      status: 400,
      payload: {
        error: `winners length (${winners.length}) must match payout_bps length (${tournament.payout_bps.length}).`,
      },
    }
  }
  if (!winners.every((w) => isAddress(w))) {
    return { status: 400, payload: { error: 'All winners must be valid EVM addresses.' } }
  }

  const chainId = getActiveBaseChainId(env.VITE_BASE_CHAIN_ID)
  const verifyingContract = getEscrowAddressFromEnv(env)
  if (verifyingContract === ATTEST_CHAIN_FALLBACK_ESCROW) {
    return { status: 503, payload: { error: 'PASA_ESCROW_ADDRESS is not configured.' } }
  }

  const account = privateKeyToAccount(oracleKey as Hex)
  const signature = await account.signTypedData({
    domain: {
      name: 'PasaEscrow',
      version: '1',
      chainId,
      verifyingContract,
    },
    types: SETTLE_CUP_EIP712_TYPES,
    primaryType: 'SettleCup',
    message: {
      cupId: tournament.cup_id_bytes32 as Hex,
      winners: winners as Address[],
      finalTranscriptHash: finalTranscriptHash as Hex,
    },
  })

  const updated = await db.updateTournament(tournament.id, {
    status: 'settling',
    final_transcript_hash: finalTranscriptHash,
    oracle_signature: signature,
    winners_roster: params.body.winnersRoster ?? tournament.winners_roster,
  })

  return {
    status: 200,
    payload: {
      ok: true,
      cupId: tournament.cup_id_bytes32,
      oracleAddress: account.address,
      verifyingContract,
      chainId,
      signature,
      tournament: updated,
    },
  }
}
