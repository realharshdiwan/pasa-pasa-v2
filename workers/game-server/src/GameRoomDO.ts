import { PasaRoomCore, type ClientRoomMessage, type RoomInitConfig } from './roomCore.ts'
import { syncMatchToSupabase, type WorkerEnv } from './supabaseSync.ts'

interface DurableObjectStateLike {
  acceptWebSocket(ws: WebSocket, tags?: string[]): void
  getWebSockets(tag?: string): WebSocket[]
  storage: {
    setAlarm(scheduledTime: number): Promise<void>
  }
}

/**
 * Cloudflare Durable Object for an authoritative Pasa match room.
 * Keeps active match state and clocks in memory during live play (zero DO storage writes per move)
 * and syncs once to Supabase upon match completion.
 */
export class GameRoomDO {
  private ctx: DurableObjectStateLike
  private env: WorkerEnv
  private core: PasaRoomCore | null = null

  constructor(ctx: DurableObjectStateLike, env: WorkerEnv) {
    this.ctx = ctx
    this.env = env
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === 'POST' && url.pathname.endsWith('/init')) {
      const cfg = (await request.json()) as RoomInitConfig
      if (!this.core) {
        this.core = new PasaRoomCore(cfg, (payload) => syncMatchToSupabase(this.env, payload))
      }
      return Response.json({ ok: true, matchId: this.core.state.matchId })
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      if (!this.core) {
        return new Response('Room not initialized', { status: 404 })
      }
      return Response.json(this.core.getLiveStateSnapshot())
    }

    if (!this.core) {
      const matchId = url.searchParams.get('matchId') ?? crypto.randomUUID()
      const roomCode = url.searchParams.get('roomCode') ?? matchId.slice(0, 6).toUpperCase()
      const ruleEngine = (url.searchParams.get('ruleEngine') as RoomInitConfig['ruleEngine']) ?? 'classic_dice'
      const queueType = (url.searchParams.get('queueType') as RoomInitConfig['queueType']) ?? '4p_rapid'
      const isRanked = url.searchParams.get('isRanked') !== 'false'
      const timeControlType = (url.searchParams.get('timeControl') as RoomInitConfig['timeControlType']) ?? 'fischer_5_3'
      const tournamentId = url.searchParams.get('tournamentId') ?? undefined

      this.core = new PasaRoomCore(
        { matchId, roomCode, ruleEngine, queueType, isRanked, timeControlType, tournamentId },
        (payload) => syncMatchToSupabase(this.env, payload),
      )
    }

    // Hibernatable WebSocket pair (Cloudflare Workers runtime global WebSocketPair)
    const Pair = (globalThis as unknown as { WebSocketPair: new () => [WebSocket, WebSocket] })
      .WebSocketPair
    const [client, server] = new Pair()
    const playerId = url.searchParams.get('playerId') ?? ''
    this.ctx.acceptWebSocket(server, playerId ? [playerId] : [])

    return new Response(null, { status: 101, webSocket: client } as ResponseInit)
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!this.core) return
    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message)
    const msg = JSON.parse(raw) as ClientRoomMessage

    if (msg.type === 'JOIN') {
      try {
        const seat = this.core.assignPlayerToSeat({
          playerId: msg.playerId,
          username: msg.username,
          elo: msg.elo,
          preferredSeat: msg.preferredSeat,
        })
        ;(ws as unknown as { serializeAttachment?: (v: unknown) => void }).serializeAttachment?.({
          playerId: msg.playerId,
          seat,
        })
        this.broadcast('HYDRATE')
        await this.scheduleNextAlarm()
      } catch (err) {
        ws.send(JSON.stringify({ type: 'ERROR', error: (err as Error).message }))
      }
      return
    }

    const attachment = (
      ws as unknown as { deserializeAttachment?: () => { playerId?: string } | null }
    ).deserializeAttachment?.()
    const playerId = attachment?.playerId ?? ''
    const res = this.core.handleClientAction(playerId, msg)
    if (!res.ok) {
      ws.send(JSON.stringify({ type: 'ERROR', error: res.error }))
      return
    }

    if (res.broadcastEvent) {
      this.broadcast(res.broadcastEvent)
    }
    await this.scheduleNextAlarm()
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    if (!this.core) return
    const attachment = (
      ws as unknown as { deserializeAttachment?: () => { playerId?: string } | null }
    ).deserializeAttachment?.()
    if (!attachment?.playerId) return

    const seat = this.core.handleDisconnect(attachment.playerId)
    if (seat) {
      this.broadcast('SEAT_DISCONNECTED', { seat })
      await this.scheduleNextAlarm()
    }
  }

  async alarm(): Promise<void> {
    if (!this.core) return
    const { changed } = this.core.tickTimers()
    if (changed) {
      this.broadcast('STATE_UPDATE')
    }
    await this.scheduleNextAlarm()
  }

  private async scheduleNextAlarm(): Promise<void> {
    if (!this.core) return
    const next = this.core.getNextAlarmTimestampMs()
    if (next !== null) {
      await this.ctx.storage.setAlarm(next)
    }
  }

  private broadcast(eventType: string, extra?: Record<string, unknown>): void {
    if (!this.core) return
    const payload = JSON.stringify({
      type: eventType,
      ...this.core.getLiveStateSnapshot(),
      ...extra,
    })
    for (const sock of this.ctx.getWebSockets()) {
      try {
        sock.send(payload)
      } catch {
        // Ignore closed socket
      }
    }
  }
}
