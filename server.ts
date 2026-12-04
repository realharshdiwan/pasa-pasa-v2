import express from 'express'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import dotenv from 'dotenv'
import { createServer as createViteServer } from 'vite'
import type {
  LadderId,
  QueueType,
  RuleEngine,
  TimeControlType,
} from './packages/engine/src/index.ts'
import { TURN_ORDER } from './packages/engine/src/index.ts'
import {
  PasaRoomCore,
  type ClientRoomMessage,
  type MatchCompletionPayload,
  type RoomInitConfig,
} from './workers/game-server/src/roomCore.ts'
import { MatchmakerCore } from './workers/game-server/src/MatchmakerDO.ts'
import { syncMatchToSupabase } from './workers/game-server/src/supabaseSync.ts'
import {
  authenticateBearerUser,
  getAtelierDb,
} from './api/_lib/atelierStoreBackend.ts'
import { processCreateOrder } from './api/store/create-order.ts'
import { processRazorpayWebhook } from './api/webhooks/razorpay.ts'
import { processCryptoWebhook } from './api/webhooks/crypto.ts'
import {
  getEscrowAddressFromEnv,
  getTournamentDb,
  handleTournamentMatchFinished,
  launchTournamentRoundNow,
  registerPlayerInTournament,
} from './api/_lib/tournamentBackend.ts'
import { processAttestCup } from './api/tournaments/attest.ts'
import { processRegisterSponsoredCup } from './api/tournaments/register-cup.ts'
import { processConfirmClaim } from './api/tournaments/confirm-claim.ts'
import { getActiveBaseChainId, getUsdcAddressForChain } from './src/utils/pasaEscrow.ts'
import { ATELIER_CATALOG } from './src/utils/cosmetics.ts'

dotenv.config()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 3000)

interface RoomEntry {
  core: PasaRoomCore
  sockets: Map<WebSocket, { playerId: string }>
  botTimer: NodeJS.Timeout | null
}

const rooms = new Map<string, RoomEntry>()
const matchmaker = new MatchmakerCore()

// Local mirror of finished matches & Elo ladders for immediate dev inspection / when Supabase env is unset
const finishedMatches = new Map<string, MatchCompletionPayload>()
const localLadders: Record<
  LadderId,
  Array<{ userId: string; username: string; elo: number; wins: number; gamesPlayed: number }>
> = {
  classic_dice_2v2: [
    { userId: 'seed-1', username: 'Vikramaditya', elo: 1485, wins: 19, gamesPlayed: 27 },
    { userId: 'seed-2', username: 'Arundhati', elo: 1412, wins: 15, gamesPlayed: 24 },
    { userId: 'seed-3', username: 'Raghavendra', elo: 1340, wins: 11, gamesPlayed: 20 },
  ],
  classic_dice_ffa: [
    { userId: 'seed-4', username: 'Chanakya_IV', elo: 1510, wins: 14, gamesPlayed: 31 },
    { userId: 'seed-5', username: 'MeeraBai', elo: 1398, wins: 9, gamesPlayed: 22 },
  ],
  sabha_2v2: [
    { userId: 'seed-6', username: 'Senapati_Rao', elo: 1560, wins: 22, gamesPlayed: 29 },
    { userId: 'seed-7', username: 'Kaveri_V', elo: 1472, wins: 17, gamesPlayed: 25 },
  ],
  sabha_ffa: [
    { userId: 'seed-8', username: 'Chakravartin', elo: 1604, wins: 18, gamesPlayed: 28 },
    { userId: 'seed-9', username: 'AshtapadaPro', elo: 1445, wins: 12, gamesPlayed: 23 },
  ],
}

function recordLocalCompletion(payload: MatchCompletionPayload): void {
  finishedMatches.set(payload.matchId, payload)
  if (!payload.isRanked || !payload.ladder) return
  const list = localLadders[payload.ladder]
  for (const seat of TURN_ORDER) {
    const p = payload.participants[seat]
    if (p.isBot || !p.playerId) continue
    const delta = payload.eloDeltas[seat]
    const won = payload.state.players[seat].placement === 1
    const existing = list.find((item) => item.userId === p.playerId)
    if (existing) {
      existing.elo = Math.max(100, existing.elo + delta)
      existing.gamesPlayed += 1
      if (won) existing.wins += 1
      existing.username = p.username
    } else {
      list.push({
        userId: p.playerId,
        username: p.username,
        elo: Math.max(100, p.elo + delta),
        wins: won ? 1 : 0,
        gamesPlayed: 1,
      })
    }
  }
  list.sort((a, b) => b.elo - a.elo)
}

function spawnBracketMatchRoom(match: {
  tournamentId: string
  roomCode: string
  matchId: string
  mode: '2v2_alliance' | '4p_rapid'
  ruleEngine: RuleEngine
}): void {
  getOrCreateRoom({
    matchId: match.matchId,
    roomCode: match.roomCode,
    ruleEngine: match.ruleEngine,
    queueType: match.mode,
    isRanked: false,
    timeControlType: 'fischer_5_3',
    tournamentId: match.tournamentId,
  })
}

function getOrCreateRoom(cfg: RoomInitConfig): RoomEntry {
  const existing = rooms.get(cfg.roomCode)
  if (existing) return existing

  const core = new PasaRoomCore(cfg, async (payload) => {
    recordLocalCompletion(payload)
    await syncMatchToSupabase(
      {
        SUPABASE_URL: process.env.SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      },
      payload,
    )
    if (payload.tournamentId) {
      await handleTournamentMatchFinished({
        tournamentId: payload.tournamentId,
        matchId: payload.matchId,
        roomCode: payload.roomCode,
        transcriptHash: payload.state.transcriptHash ?? '',
        seats: {
          red: {
            userId: payload.participants.red.isBot ? null : payload.participants.red.playerId,
            username: payload.participants.red.username,
            placement: payload.state.players.red.placement ?? 4,
            points: payload.state.players.red.points,
          },
          blue: {
            userId: payload.participants.blue.isBot ? null : payload.participants.blue.playerId,
            username: payload.participants.blue.username,
            placement: payload.state.players.blue.placement ?? 4,
            points: payload.state.players.blue.points,
          },
          yellow: {
            userId: payload.participants.yellow.isBot ? null : payload.participants.yellow.playerId,
            username: payload.participants.yellow.username,
            placement: payload.state.players.yellow.placement ?? 4,
            points: payload.state.players.yellow.points,
          },
          green: {
            userId: payload.participants.green.isBot ? null : payload.participants.green.playerId,
            username: payload.participants.green.username,
            placement: payload.state.players.green.placement ?? 4,
            points: payload.state.players.green.points,
          },
        },
        winningTeam: payload.state.winningTeam,
        onSpawnMatch: spawnBracketMatchRoom,
        onFinalReadyForAttestation: async (args) => {
          await processAttestCup({
            secretHeader: process.env.INTERNAL_ORACLE_SECRET,
            body: {
              tournamentId: args.tournamentId,
              finalTranscriptHash: args.finalTranscriptHash,
              winners: args.winners,
              winnersRoster: args.winnersRoster,
            },
          })
        },
      })
    }
  })

  const entry: RoomEntry = {
    core,
    sockets: new Map(),
    botTimer: null,
  }
  rooms.set(cfg.roomCode, entry)
  return entry
}

function broadcastRoom(entry: RoomEntry, eventType: string, extra?: Record<string, unknown>): void {
  const payload = JSON.stringify({
    type: eventType,
    ...entry.core.getLiveStateSnapshot(),
    ...extra,
  })
  for (const sock of entry.sockets.keys()) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(payload)
    }
  }
}

function scheduleBotStepIfNeeded(entry: RoomEntry): void {
  if (entry.core.state.phase !== 'playing') return
  const activeSeat = entry.core.state.currentTurn
  if (!entry.core.participants[activeSeat]?.isBot) return
  if (entry.botTimer) return

  entry.botTimer = setTimeout(() => {
    entry.botTimer = null
    if (entry.core.stepBotIfActive()) {
      broadcastRoom(entry, 'STATE_UPDATE')
      scheduleBotStepIfNeeded(entry)
    }
  }, 550)
}

// Sweep active rooms every 500ms for clock flags & 45s disconnect grace timeouts
setInterval(() => {
  const now = Date.now()
  for (const entry of rooms.values()) {
    const res = entry.core.tickTimers(now)
    if (res.changed) {
      broadcastRoom(entry, 'STATE_UPDATE', {
        forfeitedSeats: res.forfeitedSeats,
        timedOutSeat: res.timedOutSeat,
      })
      scheduleBotStepIfNeeded(entry)
    }
  }
}, 500)

async function startServer(): Promise<void> {
  const app = express()

  // Razorpay webhook MUST receive raw unparsed Buffer for HMAC-SHA256 verification
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json' }),
    async (req, res) => {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(JSON.stringify(req.body ?? {}))
      const sigHeader = req.headers['x-razorpay-signature']
      const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader
      const result = await processRazorpayWebhook({ rawBody, signature })
      res.status(result.status).json(result.payload)
    },
  )

  app.use(express.json())

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size })
  })

  app.get('/api/store/catalog', (_req, res) => {
    res.json({ items: ATELIER_CATALOG })
  })

  app.get('/api/store/inventory', async (req, res) => {
    const user = await authenticateBearerUser(req.headers.authorization)
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' })
      return
    }
    const db = getAtelierDb()
    const ownedIds = await db.getOwnedIds(user.id)
    const defaults = ATELIER_CATALOG.filter((c) => c.isDefault).map((c) => c.id)
    res.json({ ownedIds: Array.from(new Set([...defaults, ...ownedIds])) })
  })

  app.post('/api/store/create-order', async (req, res) => {
    const result = await processCreateOrder({
      authHeader: req.headers.authorization,
      body: (req.body ?? {}) as { cosmeticId?: string; provider?: 'razorpay' | 'base_usdc' },
    })
    res.status(result.status).json(result.payload)
  })

  app.post('/api/webhooks/crypto', async (req, res) => {
    const result = await processCryptoWebhook({
      body: (req.body ?? {}) as { orderId?: string; txHash?: string },
      authHeader: req.headers.authorization,
    })
    res.status(result.status).json(result.payload)
  })

  app.get('/api/tournaments', async (_req, res) => {
    const db = getTournamentDb()
    const list = await db.listTournaments()
    const chainId = getActiveBaseChainId(process.env.VITE_BASE_CHAIN_ID)
    res.json({
      tournaments: list.map(({ tournament, entries }) => ({
        ...tournament,
        entries,
      })),
      chainId,
      escrowAddress: getEscrowAddressFromEnv(),
      usdcAddress: getUsdcAddressForChain(chainId, process.env.VITE_USDC_ADDRESS),
    })
  })

  app.get('/api/tournaments/:id', async (req, res) => {
    const db = getTournamentDb()
    const found = await db.getTournament(req.params.id)
    if (!found) {
      res.status(404).json({ error: 'Tournament not found.' })
      return
    }
    const chainId = getActiveBaseChainId(process.env.VITE_BASE_CHAIN_ID)
    res.json({
      tournament: found.tournament,
      entries: found.entries,
      chainId,
      escrowAddress: getEscrowAddressFromEnv(),
      usdcAddress: getUsdcAddressForChain(chainId, process.env.VITE_USDC_ADDRESS),
    })
  })

  app.post('/api/tournaments/register', async (req, res) => {
    const user = await authenticateBearerUser(req.headers.authorization)
    if (!user) {
      res.status(401).json({ error: 'Sign in required to register for a Sabha Cup.' })
      return
    }
    const body = (req.body ?? {}) as {
      tournamentId?: string
      username?: string
      walletAddress?: string
      teamKey?: string
    }
    if (!body.tournamentId) {
      res.status(400).json({ error: 'tournamentId is required.' })
      return
    }
    const result = await registerPlayerInTournament({
      tournamentId: body.tournamentId,
      userId: user.id,
      username: body.username || 'Senapati',
      walletAddress: body.walletAddress,
      teamKey: body.teamKey,
      onSpawnMatch: spawnBracketMatchRoom,
    })
    res.status(result.status).json(result.payload)
  })

  app.post('/api/tournaments/:id/launch-round', async (req, res) => {
    const user = await authenticateBearerUser(req.headers.authorization)
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' })
      return
    }
    const result = await launchTournamentRoundNow({
      tournamentId: req.params.id,
      onSpawnMatch: spawnBracketMatchRoom,
    })
    res.status(result.status).json(result.payload)
  })

  app.post('/api/tournaments/register-cup', async (req, res) => {
    const result = await processRegisterSponsoredCup({
      authHeader: req.headers.authorization,
      body: (req.body ?? {}) as {
        txHash?: string
        title?: string
        mode?: '2v2_alliance' | '4p_rapid'
        ruleEngine?: RuleEngine
        maxParticipants?: number
        isPlatformSponsored?: boolean
      },
    })
    res.status(result.status).json(result.payload)
  })

  app.post('/api/tournaments/attest', async (req, res) => {
    const headerSecret = req.headers['x-oracle-secret']
    const secretStr = Array.isArray(headerSecret) ? headerSecret[0] : headerSecret
    const result = await processAttestCup({
      secretHeader: secretStr,
      body: (req.body ?? {}) as {
        tournamentId?: string
        finalTranscriptHash?: string
        winners?: string[]
      },
    })
    res.status(result.status).json(result.payload)
  })

  app.post('/api/tournaments/confirm-claim', async (req, res) => {
    const result = await processConfirmClaim({
      body: (req.body ?? {}) as {
        tournamentId?: string
        slotIndex?: number
        txHash?: string
      },
    })
    res.status(result.status).json(result.payload)
  })

  app.post('/api/rooms', (req, res) => {
    const body = (req.body ?? {}) as Partial<{
      ruleEngine: RuleEngine
      queueType: QueueType
      isRanked: boolean
      timeControlType: TimeControlType
      tournamentId: string
    }>
    const matchId = crypto.randomUUID()
    const roomCode = Math.random().toString(36).slice(2, 8).toUpperCase()
    const ruleEngine: RuleEngine =
      body.ruleEngine === 'sabha_diceless' ? 'sabha_diceless' : 'classic_dice'
    const queueType: QueueType =
      body.queueType === '2v2_alliance' || body.queueType === 'custom'
        ? body.queueType
        : '4p_rapid'
    const timeControlType: TimeControlType =
      body.timeControlType === 'blitz_30s' ? 'blitz_30s' : 'fischer_5_3'
    const isRanked = queueType === 'custom' || body.tournamentId ? false : body.isRanked !== false

    const entry = getOrCreateRoom({
      matchId,
      roomCode,
      ruleEngine,
      queueType,
      isRanked,
      timeControlType,
      tournamentId: body.tournamentId,
    })

    res.json({
      roomCode: entry.core.config.roomCode,
      matchId: entry.core.state.matchId,
      ruleEngine,
      queueType,
      isRanked,
      timeControlType,
      tournamentId: body.tournamentId,
    })
  })

  app.get('/api/rooms/:code', (req, res) => {
    const entry = rooms.get(req.params.code.toUpperCase())
    if (!entry) {
      res.status(404).json({ error: 'Room not found' })
      return
    }
    res.json({
      config: entry.core.config,
      ...entry.core.getLiveStateSnapshot(),
    })
  })

  app.get('/api/matchmaker/status', (_req, res) => {
    res.json({ queues: matchmaker.getQueueCounts() })
  })

  app.post('/api/matchmaker/enqueue', (req, res) => {
    const body = req.body as {
      playerId: string
      username: string
      elo?: number
      ruleEngine?: RuleEngine
      queueType?: Exclude<QueueType, 'custom'>
      timeControlType?: TimeControlType
    }
    if (!body?.playerId || !body?.username) {
      res.status(400).json({ error: 'playerId and username are required' })
      return
    }
    const ruleEngine: RuleEngine =
      body.ruleEngine === 'sabha_diceless' ? 'sabha_diceless' : 'classic_dice'
    const queueType: Exclude<QueueType, 'custom'> =
      body.queueType === '2v2_alliance' ? '2v2_alliance' : '4p_rapid'
    const timeControlType: TimeControlType =
      body.timeControlType === 'blitz_30s' ? 'blitz_30s' : 'fischer_5_3'

    const ticket = matchmaker.enqueue({
      playerId: body.playerId,
      username: body.username,
      elo: body.elo ?? 1200,
      ruleEngine,
      queueType,
      timeControlType,
      enqueuedAtMs: Date.now(),
    })

    if (ticket) {
      getOrCreateRoom({
        matchId: ticket.matchId,
        roomCode: ticket.roomCode,
        ruleEngine: ticket.ruleEngine,
        queueType: ticket.queueType,
        isRanked: true,
        timeControlType: ticket.timeControlType,
      })
    }

    res.json({ matched: ticket !== null, ticket, queues: matchmaker.getQueueCounts() })
  })

  app.post('/api/matchmaker/dequeue', (req, res) => {
    const { playerId } = (req.body ?? {}) as { playerId?: string }
    if (playerId) matchmaker.dequeue(playerId)
    res.json({ ok: true, queues: matchmaker.getQueueCounts() })
  })

  app.get('/api/leaderboard', async (req, res) => {
    const ladder = (req.query.ladder as LadderId) || 'sabha_2v2'
    if (!localLadders[ladder]) {
      res.status(400).json({ error: 'Invalid ladder' })
      return
    }

    if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const supaRes = await fetch(
          `${process.env.SUPABASE_URL}/rest/v1/ratings?ladder=eq.${ladder}&select=elo,wins,games_played,users(id,username)&order=elo.desc&limit=25`,
          {
            headers: {
              apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
              Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
            },
          },
        )
        if (supaRes.ok) {
          const rows = (await supaRes.json()) as Array<{
            elo: number
            wins: number
            games_played: number
            users?: { id: string; username: string } | null
          }>
          if (rows.length > 0) {
            res.json({
              ladder,
              entries: rows.map((r) => ({
                userId: r.users?.id ?? '',
                username: r.users?.username ?? 'Player',
                elo: r.elo,
                wins: r.wins,
                gamesPlayed: r.games_played,
              })),
            })
            return
          }
        }
      } catch {
        // Fallback to local mirror
      }
    }

    res.json({ ladder, entries: localLadders[ladder] })
  })

  app.get('/api/matches/:id', (req, res) => {
    const found = finishedMatches.get(req.params.id)
    if (!found) {
      res.status(404).json({ error: 'Match not found' })
      return
    }
    res.json(found)
  })

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist')
    app.use(express.static(distDir))
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  }

  const server = http.createServer(app)
  const wss = new WebSocketServer({ noServer: true })

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host || 'localhost'}`)
    if (!url.pathname.startsWith('/ws/room/')) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request)
    })
  })

  wss.on('connection', (ws, request) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host || 'localhost'}`)
    const roomCode = (url.pathname.split('/')[3] || 'DEFAULT').toUpperCase()
    const ruleEngine = (url.searchParams.get('ruleEngine') as RuleEngine) || 'classic_dice'
    const queueType = (url.searchParams.get('queueType') as QueueType) || '4p_rapid'
    const timeControlType =
      (url.searchParams.get('timeControl') as TimeControlType) || 'fischer_5_3'
    const isRanked = url.searchParams.get('isRanked') !== 'false'
    const matchId = url.searchParams.get('matchId') || crypto.randomUUID()
    const tournamentId = url.searchParams.get('tournamentId') || undefined

    const entry = getOrCreateRoom({
      matchId,
      roomCode,
      ruleEngine,
      queueType,
      isRanked,
      timeControlType,
      tournamentId,
    })
    entry.sockets.set(ws, { playerId: '' })

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as ClientRoomMessage
        if (msg.type === 'JOIN') {
          const seat = entry.core.assignPlayerToSeat({
            playerId: msg.playerId,
            username: msg.username,
            elo: msg.elo,
            preferredSeat: msg.preferredSeat,
            loadout: msg.loadout,
          })
          entry.sockets.set(ws, { playerId: msg.playerId })
          ws.send(
            JSON.stringify({
              type: 'SEAT_ASSIGNED',
              seat,
              roomCode: entry.core.config.roomCode,
              matchId: entry.core.state.matchId,
            }),
          )
          broadcastRoom(entry, 'HYDRATE')
          scheduleBotStepIfNeeded(entry)
          return
        }

        const meta = entry.sockets.get(ws)
        const res = entry.core.handleClientAction(meta?.playerId ?? '', msg)
        if (!res.ok) {
          ws.send(JSON.stringify({ type: 'ERROR', error: res.error }))
          return
        }
        if (res.broadcastEvent) {
          broadcastRoom(entry, res.broadcastEvent)
          scheduleBotStepIfNeeded(entry)
        }
      } catch (err) {
        ws.send(
          JSON.stringify({
            type: 'ERROR',
            error: err instanceof Error ? err.message : 'Malformed packet',
          }),
        )
      }
    })

    ws.on('close', () => {
      const meta = entry.sockets.get(ws)
      entry.sockets.delete(ws)
      if (meta?.playerId) {
        const seat = entry.core.handleDisconnect(meta.playerId)
        if (seat) {
          broadcastRoom(entry, 'SEAT_DISCONNECTED', { seat })
        }
      }
    })
  })

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pasa authoritative server listening on http://localhost:${PORT}`)
  })
}

void startServer()
