import { TURN_ORDER } from '../../../packages/engine/src/index.ts'
import type { MatchCompletionPayload } from './roomCore.ts'

export interface WorkerEnv {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  TOURNAMENT_COMPLETE_WEBHOOK_URL?: string
  INTERNAL_ORACLE_SECRET?: string
}

/**
 * Persists a finished match and updates the 4 Elo ladders once at match completion.
 * Runs strictly server-side using SUPABASE_SERVICE_ROLE_KEY.
 */
export async function syncMatchToSupabase(
  env: WorkerEnv,
  payload: MatchCompletionPayload,
): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return
  }

  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates',
  }

  const seatsJson = Object.fromEntries(
    TURN_ORDER.map((seat) => [
      seat,
      {
        userId: payload.participants[seat].isBot ? null : payload.participants[seat].playerId,
        username: payload.participants[seat].username,
        team: payload.state.players[seat].team,
        points: payload.state.players[seat].points,
        placement: payload.state.players[seat].placement,
        eloDelta: payload.eloDeltas[seat],
        forfeited: payload.state.players[seat].forfeited,
      },
    ]),
  )

  const winnerId =
    payload.state.winnerSeat && !payload.participants[payload.state.winnerSeat].isBot
      ? payload.participants[payload.state.winnerSeat].playerId
      : null

  await fetch(`${env.SUPABASE_URL}/rest/v1/matches`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id: payload.matchId,
      room_code: payload.roomCode,
      rule_engine: payload.ruleEngine,
      queue_type: payload.queueType,
      ladder: payload.ladder,
      is_ranked: payload.isRanked,
      time_control: payload.state.timeControl,
      status: 'finished',
      termination_reason: payload.state.terminationReason,
      seats: seatsJson,
      sinhasana_claims: payload.state.sinhasanaClaims,
      moves: payload.state.moves,
      winning_team: payload.state.winningTeam,
      winner_user_id: winnerId,
      transcript_hash: payload.state.transcriptHash,
      tournament_id: payload.tournamentId ?? null,
      finished_at: new Date().toISOString(),
    }),
  })

  if (!payload.isRanked || !payload.ladder) {
    return
  }

  for (const seat of TURN_ORDER) {
    const p = payload.participants[seat]
    if (p.isBot || !p.playerId) continue
    const delta = payload.eloDeltas[seat]
    const nextElo = Math.max(100, p.elo + delta)
    const won = payload.state.players[seat].placement === 1

    const existingRes = await fetch(
      `${env.SUPABASE_URL}/rest/v1/ratings?user_id=eq.${encodeURIComponent(p.playerId)}&ladder=eq.${payload.ladder}&select=elo,peak_elo,games_played,wins,losses`,
      { headers },
    )
    const rows = (await existingRes.json()) as Array<{
      elo: number
      peak_elo: number
      games_played: number
      wins: number
      losses: number
    }>
    const prev = rows[0] ?? {
      elo: 1200,
      peak_elo: 1200,
      games_played: 0,
      wins: 0,
      losses: 0,
    }
    const updatedElo = Math.max(100, prev.elo + delta)
    await fetch(`${env.SUPABASE_URL}/rest/v1/ratings`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        user_id: p.playerId,
        ladder: payload.ladder,
        elo: updatedElo,
        peak_elo: Math.max(prev.peak_elo, updatedElo, nextElo),
        games_played: prev.games_played + 1,
        wins: prev.wins + (won ? 1 : 0),
        losses: prev.losses + (won ? 0 : 1),
        updated_at: new Date().toISOString(),
      }),
    })
  }

  if (
    payload.tournamentId &&
    env.TOURNAMENT_COMPLETE_WEBHOOK_URL &&
    env.INTERNAL_ORACLE_SECRET
  ) {
    await fetch(env.TOURNAMENT_COMPLETE_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-oracle-secret': env.INTERNAL_ORACLE_SECRET,
      },
      body: JSON.stringify({
        tournamentId: payload.tournamentId,
        matchId: payload.matchId,
        roomCode: payload.roomCode,
        transcriptHash: payload.state.transcriptHash,
        seats: seatsJson,
        winningTeam: payload.state.winningTeam,
      }),
    })
  }
}
