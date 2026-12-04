import {
  BLITZ_30S_TIME_CONTROL,
  DEFAULT_FISCHER_TIME_CONTROL,
  TURN_ORDER,
  applyDieRoll,
  applyDisconnectForfeit,
  applyMove,
  applyPassTurn,
  applyTurnTimeout,
  compute2v2EloDeltas,
  computeFfaEloDeltas,
  createInitialGameState,
  getLegalMovesForTurn,
  resolveLadderId,
} from '../../../packages/engine/src/index.ts'
import type {
  GameState,
  LadderId,
  PieceType,
  PlayerColor,
  Position,
  QueueType,
  RuleEngine,
  TimeControlType,
} from '../../../packages/engine/src/index.ts'

export const DISCONNECT_GRACE_MS = 45_000

export interface ParticipantLoadout {
  boardTheme?: string
  stickSkin?: string
  pieceSet?: string
  flourish?: string
  soundPack?: string
  avatarFrame?: string
}

export interface SeatParticipant {
  seat: PlayerColor
  playerId: string
  username: string
  elo: number
  isBot: boolean
  connected: boolean
  disconnectedAtMs: number | null
  graceExpiresAtMs: number | null
  loadout?: ParticipantLoadout
}

export interface RoomInitConfig {
  matchId: string
  roomCode: string
  ruleEngine: RuleEngine
  queueType: QueueType
  isRanked: boolean
  timeControlType: TimeControlType
  tournamentId?: string
}

export type ClientRoomMessage =
  | {
      type: 'JOIN'
      playerId: string
      username: string
      elo?: number
      preferredSeat?: PlayerColor
      loadout?: ParticipantLoadout
    }
  | { type: 'ROLL' }
  | {
      type: 'MOVE'
      from: Position
      to: Position
      promotion?: PieceType
    }
  | { type: 'PASS' }
  | { type: 'CHAT'; text: string }
  | { type: 'FILL_BOTS' }
  | { type: 'PING' }

export interface MatchCompletionPayload {
  matchId: string
  roomCode: string
  ruleEngine: RuleEngine
  queueType: QueueType
  ladder: LadderId | null
  isRanked: boolean
  tournamentId?: string
  state: GameState
  participants: Record<PlayerColor, SeatParticipant>
  eloDeltas: Record<PlayerColor, number>
}

export interface BroadcastTarget {
  send(payload: string): void
  playerId: string | null
}

export class PasaRoomCore {
  public config: RoomInitConfig
  public state: GameState
  public participants: Record<PlayerColor, SeatParticipant>
  public turnStartedAtMs: number
  public chatMessages: Array<{
    id: string
    seat: PlayerColor
    sender: string
    text: string
    timestampMs: number
  }> = []
  private completionSynced = false
  private onMatchFinished?: (payload: MatchCompletionPayload) => Promise<void> | void

  constructor(
    config: RoomInitConfig,
    onMatchFinished?: (payload: MatchCompletionPayload) => Promise<void> | void,
  ) {
    this.config = config
    this.onMatchFinished = onMatchFinished
    const tc =
      config.timeControlType === 'blitz_30s'
        ? BLITZ_30S_TIME_CONTROL
        : DEFAULT_FISCHER_TIME_CONTROL

    this.state = createInitialGameState({
      matchId: config.matchId,
      ruleEngine: config.ruleEngine,
      queueType: config.queueType,
      isRanked: config.isRanked,
      timeControl: tc,
    })

    this.participants = {} as Record<PlayerColor, SeatParticipant>
    TURN_ORDER.forEach((seat, idx) => {
      this.participants[seat] = {
        seat,
        playerId: '',
        username: `Seat ${idx + 1}`,
        elo: 1200,
        isBot: false,
        connected: false,
        disconnectedAtMs: null,
        graceExpiresAtMs: null,
      }
    })
    this.turnStartedAtMs = Date.now()
  }

  public isMaskedRankedFfa(): boolean {
    return (
      this.state.isRanked &&
      this.state.queueType === '4p_rapid' &&
      this.state.phase === 'playing'
    )
  }

  public getPublicParticipants(): Record<PlayerColor, SeatParticipant> {
    const mask = this.isMaskedRankedFfa()
    const out = {} as Record<PlayerColor, SeatParticipant>
    TURN_ORDER.forEach((seat, idx) => {
      const p = this.participants[seat]
      out[seat] = mask
        ? {
            ...p,
            username: p.playerId ? `Seat ${idx + 1}` : `Open Seat ${idx + 1}`,
            loadout: undefined,
          }
        : { ...p }
    })
    return out
  }

  public getLiveStateSnapshot(nowMs: number = Date.now()): {
    state: GameState
    participants: Record<PlayerColor, SeatParticipant>
    turnStartedAtMs: number
    serverNowMs: number
    chatEnabled: boolean
    chatMessages: PasaRoomCore['chatMessages']
  } {
    // Project live remainingMs for active turn without mutating stored clock until move/timeout
    const projectedPlayers = {
      red: { ...this.state.players.red },
      blue: { ...this.state.players.blue },
      yellow: { ...this.state.players.yellow },
      green: { ...this.state.players.green },
    }
    if (this.state.phase === 'playing' && this.allHumanSeatsAssignedOrBots()) {
      const elapsed = Math.max(0, nowMs - this.turnStartedAtMs)
      const active = this.state.currentTurn
      projectedPlayers[active].remainingMs = Math.max(
        0,
        projectedPlayers[active].remainingMs - elapsed,
      )
    }

    return {
      state: {
        ...this.state,
        players: projectedPlayers,
      },
      participants: this.getPublicParticipants(),
      turnStartedAtMs: this.turnStartedAtMs,
      serverNowMs: nowMs,
      chatEnabled: !this.isMaskedRankedFfa(),
      chatMessages: this.isMaskedRankedFfa() ? [] : this.chatMessages.slice(-40),
    }
  }

  public allHumanSeatsAssignedOrBots(): boolean {
    return TURN_ORDER.every((s) => this.participants[s].playerId !== '')
  }

  public assignPlayerToSeat(params: {
    playerId: string
    username: string
    elo?: number
    preferredSeat?: PlayerColor
    loadout?: ParticipantLoadout
    nowMs?: number
  }): PlayerColor {
    const nowMs = params.nowMs ?? Date.now()
    // Reconnect check
    const existingSeat = TURN_ORDER.find(
      (s) => this.participants[s].playerId === params.playerId,
    )
    if (existingSeat) {
      const p = this.participants[existingSeat]
      p.connected = true
      p.disconnectedAtMs = null
      p.graceExpiresAtMs = null
      if (params.username) p.username = params.username
      if (params.loadout) p.loadout = params.loadout
      return existingSeat
    }

    // Assign open seat
    let targetSeat: PlayerColor | undefined
    if (params.preferredSeat && this.participants[params.preferredSeat].playerId === '') {
      targetSeat = params.preferredSeat
    } else {
      targetSeat = TURN_ORDER.find((s) => this.participants[s].playerId === '')
    }

    if (!targetSeat) {
      throw new Error('Room is full.')
    }

    const wasReadyBefore = this.allHumanSeatsAssignedOrBots()
    this.participants[targetSeat] = {
      seat: targetSeat,
      playerId: params.playerId,
      username: params.username,
      elo: params.elo ?? 1200,
      isBot: false,
      connected: true,
      disconnectedAtMs: null,
      graceExpiresAtMs: null,
      loadout: params.loadout,
    }

    if (!wasReadyBefore && this.allHumanSeatsAssignedOrBots()) {
      this.turnStartedAtMs = nowMs
    }

    return targetSeat
  }

  public fillEmptySeatsWithBots(nowMs: number = Date.now()): void {
    const botNames: Record<PlayerColor, string> = {
      red: 'Agni Bot',
      blue: 'Varuna Bot',
      yellow: 'Surya Bot',
      green: 'Vayu Bot',
    }
    const wasReady = this.allHumanSeatsAssignedOrBots()
    for (const seat of TURN_ORDER) {
      if (this.participants[seat].playerId === '') {
        this.participants[seat] = {
          seat,
          playerId: `bot-${seat}`,
          username: botNames[seat],
          elo: 1200,
          isBot: true,
          connected: true,
          disconnectedAtMs: null,
          graceExpiresAtMs: null,
        }
      }
    }
    if (!wasReady) {
      this.turnStartedAtMs = nowMs
    }
  }

  public handleDisconnect(playerId: string, nowMs: number = Date.now()): PlayerColor | null {
    const seat = TURN_ORDER.find((s) => this.participants[s].playerId === playerId)
    if (!seat) return null
    const p = this.participants[seat]
    if (p.isBot) return null
    p.connected = false
    p.disconnectedAtMs = nowMs
    p.graceExpiresAtMs = nowMs + DISCONNECT_GRACE_MS
    return seat
  }

  public tickTimers(nowMs: number = Date.now()): {
    changed: boolean
    forfeitedSeats: PlayerColor[]
    timedOutSeat: PlayerColor | null
  } {
    if (this.state.phase !== 'playing') {
      return { changed: false, forfeitedSeats: [], timedOutSeat: null }
    }

    let changed = false
    const forfeitedSeats: PlayerColor[] = []

    // 1. Check 45s disconnect grace timeouts
    for (const seat of TURN_ORDER) {
      const p = this.participants[seat]
      if (
        !p.isBot &&
        p.playerId !== '' &&
        !p.connected &&
        p.graceExpiresAtMs !== null &&
        nowMs >= p.graceExpiresAtMs &&
        !this.state.players[seat].isEliminated
      ) {
        this.state = applyDisconnectForfeit(this.state, seat)
        p.graceExpiresAtMs = null
        forfeitedSeats.push(seat)
        changed = true
      }
    }

    if (this.state.phase === 'finished') {
      void this.triggerCompletionOnce()
      return { changed: true, forfeitedSeats, timedOutSeat: null }
    }

    // 2. Check active clock expiration
    let timedOutSeat: PlayerColor | null = null
    if (this.allHumanSeatsAssignedOrBots()) {
      const activeSeat = this.state.currentTurn
      const elapsed = Math.max(0, nowMs - this.turnStartedAtMs)
      if (elapsed >= this.state.players[activeSeat].remainingMs) {
        this.state = applyTurnTimeout(this.state, activeSeat)
        this.turnStartedAtMs = nowMs
        timedOutSeat = activeSeat
        changed = true
      }
    }

    if (this.state.phase === 'finished') {
      void this.triggerCompletionOnce()
    }

    return { changed, forfeitedSeats, timedOutSeat }
  }

  public handleClientAction(
    playerId: string,
    msg: ClientRoomMessage,
    nowMs: number = Date.now(),
  ): { ok: boolean; error?: string; broadcastEvent?: string } {
    if (msg.type === 'PING') {
      return { ok: true }
    }

    if (msg.type === 'FILL_BOTS') {
      this.fillEmptySeatsWithBots(nowMs)
      return { ok: true, broadcastEvent: 'HYDRATE' }
    }

    const seat = TURN_ORDER.find((s) => this.participants[s].playerId === playerId)
    if (!seat) {
      return { ok: false, error: 'Player is not seated in this match.' }
    }

    if (msg.type === 'CHAT') {
      if (this.isMaskedRankedFfa()) {
        return { ok: false, error: 'Public chat is disabled during ranked 4P FFA matches.' }
      }
      const trimmed = msg.text.trim().slice(0, 200)
      if (!trimmed) return { ok: false, error: 'Empty chat message.' }
      this.chatMessages.push({
        id: `${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        seat,
        sender: this.participants[seat].username,
        text: trimmed,
        timestampMs: nowMs,
      })
      return { ok: true, broadcastEvent: 'CHAT' }
    }

    const elapsedMs = Math.max(0, nowMs - this.turnStartedAtMs)

    try {
      if (msg.type === 'ROLL') {
        this.state = applyDieRoll(this.state, seat)
        return { ok: true, broadcastEvent: 'STATE_UPDATE' }
      }

      if (msg.type === 'MOVE') {
        this.state = applyMove(this.state, seat, msg.from, msg.to, {
          promotionPiece: msg.promotion,
          elapsedMs,
        })
        this.turnStartedAtMs = nowMs
        if (this.state.phase === 'finished') {
          void this.triggerCompletionOnce()
        }
        return { ok: true, broadcastEvent: 'STATE_UPDATE' }
      }

      if (msg.type === 'PASS') {
        this.state = applyPassTurn(this.state, seat, elapsedMs)
        this.turnStartedAtMs = nowMs
        if (this.state.phase === 'finished') {
          void this.triggerCompletionOnce()
        }
        return { ok: true, broadcastEvent: 'STATE_UPDATE' }
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid action.',
      }
    }

    return { ok: false, error: 'Unsupported action.' }
  }

  /**
   * Executes one deterministic bot turn when the active turn belongs to a bot.
   */
  public stepBotIfActive(nowMs: number = Date.now()): boolean {
    if (this.state.phase !== 'playing') return false
    const active = this.state.currentTurn
    if (!this.participants[active].isBot) return false

    if (this.state.ruleEngine === 'classic_dice' && this.state.currentRoll === null) {
      this.state = applyDieRoll(this.state, active)
    }

    const legal = getLegalMovesForTurn(this.state)
    if (legal.length === 0) {
      this.state = applyPassTurn(this.state, active, 400)
    } else {
      // Tactical bot heuristic: Raja capture (+1000) > Sinhasana (+300) > highest capture value > promotion > forward advance
      const scored = [...legal].sort((a, b) => {
        const scoreMove = (m: (typeof legal)[number]): number => {
          let score = 0
          if (m.captured?.type === 'raja') score += 1000
          else if (m.captured?.type === 'gaja') score += 40
          else if (m.captured?.type === 'ashva') score += 30
          else if (m.captured?.type === 'nauka') score += 20
          else if (m.captured?.type === 'padati') score += 10
          if (m.sinhasanaThroneOwner) score += 35
          if (m.isPromotion) score += 25
          // Mild center preference
          const centerDist = Math.abs(3.5 - m.to.row) + Math.abs(3.5 - m.to.col)
          score += (7 - centerDist) * 0.5
          return score
        }
        return scoreMove(b) - scoreMove(a)
      })
      const chosen = scored[0]
      this.state = applyMove(this.state, active, chosen.from, chosen.to, {
        elapsedMs: 650,
      })
    }

    this.turnStartedAtMs = nowMs
    if (this.state.phase === 'finished') {
      void this.triggerCompletionOnce()
    }
    return true
  }

  public getNextAlarmTimestampMs(): number | null {
    if (this.state.phase !== 'playing') return null
    const candidates: number[] = []
    if (this.allHumanSeatsAssignedOrBots()) {
      const active = this.state.currentTurn
      candidates.push(this.turnStartedAtMs + this.state.players[active].remainingMs)
    }
    for (const seat of TURN_ORDER) {
      const p = this.participants[seat]
      if (!p.isBot && !p.connected && p.graceExpiresAtMs !== null) {
        candidates.push(p.graceExpiresAtMs)
      }
    }
    if (candidates.length === 0) return null
    return Math.min(...candidates)
  }

  private async triggerCompletionOnce(): Promise<void> {
    if (this.completionSynced || this.state.phase !== 'finished') return
    this.completionSynced = true

    const ladder = resolveLadderId(this.state.ruleEngine, this.state.queueType)
    const elos: Record<PlayerColor, number> = {
      red: this.participants.red.elo,
      blue: this.participants.blue.elo,
      yellow: this.participants.yellow.elo,
      green: this.participants.green.elo,
    }

    let eloDeltas: Record<PlayerColor, number> = {
      red: 0,
      blue: 0,
      yellow: 0,
      green: 0,
    }

    if (this.state.isRanked && ladder) {
      if (this.state.queueType === '2v2_alliance' && this.state.winningTeam) {
        eloDeltas = compute2v2EloDeltas({
          elos,
          winningTeam: this.state.winningTeam,
        })
      } else {
        eloDeltas = computeFfaEloDeltas({
          elos,
          placements: {
            red: this.state.players.red.placement ?? 4,
            blue: this.state.players.blue.placement ?? 4,
            yellow: this.state.players.yellow.placement ?? 4,
            green: this.state.players.green.placement ?? 4,
          },
        })
      }
    }

    if (this.onMatchFinished) {
      await this.onMatchFinished({
        matchId: this.state.matchId,
        roomCode: this.config.roomCode,
        ruleEngine: this.state.ruleEngine,
        queueType: this.state.queueType,
        ladder,
        isRanked: this.state.isRanked,
        tournamentId: this.config.tournamentId,
        state: this.state,
        participants: this.participants,
        eloDeltas,
      })
    }
  }
}
