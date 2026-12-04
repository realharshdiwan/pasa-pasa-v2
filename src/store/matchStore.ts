import { create } from 'zustand'
import type {
  GameState,
  PieceType,
  PlayerColor,
  Position,
  QueueType,
  RuleEngine,
  TimeControlType,
} from '@pasa/engine'
import {
  ATELIER_CATALOG,
  DEFAULT_EQUIPPED_LOADOUT,
  type EquippedLoadout,
} from '../utils/cosmetics'
import {
  clearLocalMatchHistory,
  loadLocalMatchHistory,
  recordLocalMatchHistory,
  type LocalMatchSummary,
} from '../utils/matchVerification'
import { setActiveSoundPack } from '../utils/sound'
import type { SeatParticipant } from '../../workers/game-server/src/roomCore'

export interface ChatEntry {
  id: string
  seat: PlayerColor
  sender: string
  text: string
  timestampMs: number
}

export type AppScreen = 'academy' | 'lobby' | 'tournaments' | 'match'
export type LobbyDrawer = 'none' | 'atelier' | 'rules' | 'commander' | 'rankings'

const ONBOARDING_STORAGE_KEY = 'pasa_academy_completed_v1'
const DEFAULT_OWNED_IDS = ATELIER_CATALOG.filter((c) => c.isDefault).map((c) => c.id)

function readOnboardingDone(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.get('autostart') === '1') return true
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

interface MatchStoreState {
  screen: AppScreen
  activeDrawer: LobbyDrawer
  hasCompletedOnboarding: boolean
  autoRotateBoard: boolean
  roomCode: string | null
  mySeat: PlayerColor | null
  myPlayerId: string
  myUsername: string
  gameState: GameState | null
  participants: Record<PlayerColor, SeatParticipant> | null
  turnStartedAtMs: number
  serverClockOffsetMs: number
  chatEnabled: boolean
  chatMessages: ChatEntry[]
  selectedSquare: Position | null
  errorMessage: string | null
  connectionStatus: 'disconnected' | 'connecting' | 'connected'
  isRollingAnim: boolean
  equippedLoadout: EquippedLoadout
  ownedCosmetics: string[]
  localMatchHistory: LocalMatchSummary[]
  ws: WebSocket | null
  reconnectTimer: number | null

  setScreen: (screen: AppScreen) => void
  openDrawer: (drawer: Exclude<LobbyDrawer, 'none'>) => void
  closeDrawer: () => void
  completeOnboarding: () => void
  openAcademy: () => void
  toggleAutoRotateBoard: () => void
  setIdentity: (playerId: string, username: string) => void
  setLoadout: (patch: Partial<EquippedLoadout>) => void
  setOwnedCosmetics: (ids: string[]) => void
  addOwnedCosmetic: (id: string) => void
  clearLocalSessionHistory: () => void
  selectSquare: (pos: Position | null) => void
  clearError: () => void
  setRollingAnim: (rolling: boolean) => void
  connectToRoom: (params: {
    roomCode: string
    ruleEngine: RuleEngine
    queueType: QueueType
    timeControlType: TimeControlType
    isRanked: boolean
    autoFillBots?: boolean
    matchId?: string
    tournamentId?: string
  }) => void
  disconnectRoom: () => void
  emitRoll: () => void
  emitMove: (from: Position, to: Position, promotion?: PieceType) => void
  emitPass: () => void
  emitFillBots: () => void
  emitChat: (text: string) => void
}

function buildWsUrl(params: {
  roomCode: string
  ruleEngine: RuleEngine
  queueType: QueueType
  timeControlType: TimeControlType
  isRanked: boolean
  matchId?: string
  tournamentId?: string
}): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined
  const query = new URLSearchParams({
    ruleEngine: params.ruleEngine,
    queueType: params.queueType,
    timeControl: params.timeControlType,
    isRanked: String(params.isRanked),
  })
  if (params.matchId) query.set('matchId', params.matchId)
  if (params.tournamentId) query.set('tournamentId', params.tournamentId)

  if (configured) {
    return `${configured.replace(/\/$/, '')}/room/${params.roomCode}?${query.toString()}`
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws/room/${params.roomCode}?${query.toString()}`
}

const initialOnboarded = readOnboardingDone()

export const useMatchStore = create<MatchStoreState>((set, get) => ({
  screen: initialOnboarded ? 'lobby' : 'academy',
  activeDrawer: 'none',
  hasCompletedOnboarding: initialOnboarded,
  autoRotateBoard: true,
  roomCode: null,
  mySeat: null,
  myPlayerId: '',
  myUsername: 'Senapati',
  gameState: null,
  participants: null,
  turnStartedAtMs: Date.now(),
  serverClockOffsetMs: 0,
  chatEnabled: true,
  chatMessages: [],
  selectedSquare: null,
  errorMessage: null,
  connectionStatus: 'disconnected',
  isRollingAnim: false,
  equippedLoadout: DEFAULT_EQUIPPED_LOADOUT,
  ownedCosmetics: DEFAULT_OWNED_IDS,
  localMatchHistory: loadLocalMatchHistory(),
  ws: null,
  reconnectTimer: null,

  setScreen: (screen) => set({ screen, activeDrawer: 'none' }),

  openDrawer: (drawer) => set({ activeDrawer: drawer }),

  closeDrawer: () => set({ activeDrawer: 'none' }),

  completeOnboarding: () => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1')
    } catch {
      // Ignore storage restrictions
    }
    set({ hasCompletedOnboarding: true, screen: 'lobby', activeDrawer: 'none' })
  },

  openAcademy: () => set({ screen: 'academy', activeDrawer: 'none' }),

  toggleAutoRotateBoard: () => set((s) => ({ autoRotateBoard: !s.autoRotateBoard })),

  setIdentity: (playerId, username) => set({ myPlayerId: playerId, myUsername: username }),

  setLoadout: (patch) =>
    set((s) => {
      const next = { ...s.equippedLoadout, ...patch }
      setActiveSoundPack(next.soundPack)
      return { equippedLoadout: next }
    }),

  setOwnedCosmetics: (ids) =>
    set({
      ownedCosmetics: Array.from(new Set([...DEFAULT_OWNED_IDS, ...ids])),
    }),

  addOwnedCosmetic: (id) =>
    set((s) => ({
      ownedCosmetics: s.ownedCosmetics.includes(id)
        ? s.ownedCosmetics
        : [...s.ownedCosmetics, id],
    })),

  clearLocalSessionHistory: () => {
    clearLocalMatchHistory()
    set({ localMatchHistory: [] })
  },

  selectSquare: (pos) => set({ selectedSquare: pos }),

  clearError: () => set({ errorMessage: null }),

  setRollingAnim: (isRollingAnim) => set({ isRollingAnim }),

  connectToRoom: (params) => {
    const prev = get().ws
    const prevTimer = get().reconnectTimer
    if (prevTimer) window.clearTimeout(prevTimer)
    if (prev) {
      prev.onclose = null
      prev.close()
    }

    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1')
    } catch {
      // Ignore storage restrictions
    }

    set({
      screen: 'match',
      activeDrawer: 'none',
      hasCompletedOnboarding: true,
      roomCode: params.roomCode,
      connectionStatus: 'connecting',
      errorMessage: null,
      selectedSquare: null,
    })

    const url = buildWsUrl(params)
    const ws = new WebSocket(url)

    ws.onopen = () => {
      const { myPlayerId, myUsername, equippedLoadout } = get()
      set({ connectionStatus: 'connected' })
      ws.send(
        JSON.stringify({
          type: 'JOIN',
          playerId: myPlayerId,
          username: myUsername,
          elo: 1200,
          loadout: equippedLoadout,
        }),
      )
      if (params.autoFillBots) {
        ws.send(JSON.stringify({ type: 'FILL_BOTS' }))
      }
    }

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string) as {
          type: string
          seat?: PlayerColor
          error?: string
          state?: GameState
          participants?: Record<PlayerColor, SeatParticipant>
          turnStartedAtMs?: number
          serverNowMs?: number
          chatEnabled?: boolean
          chatMessages?: ChatEntry[]
        }

        if (data.type === 'SEAT_ASSIGNED' && data.seat) {
          set({ mySeat: data.seat })
          return
        }

        if (data.type === 'ERROR') {
          set({ errorMessage: data.error ?? 'Action rejected by server.' })
          return
        }

        if (data.state && data.participants) {
          const offset = data.serverNowMs ? data.serverNowMs - Date.now() : 0
          const mySeat = get().mySeat
          let nextHistory = get().localMatchHistory
          if (data.state.phase === 'finished') {
            document.body.dataset.state = 'gameover'
            nextHistory = recordLocalMatchHistory({
              matchId: data.state.matchId,
              finishedAtMs: Date.now(),
              ruleEngine: data.state.ruleEngine,
              queueType: data.state.queueType,
              terminationReason: data.state.terminationReason,
              mySeat,
              myPlacement: mySeat ? data.state.players[mySeat].placement : null,
              myPoints: mySeat ? data.state.players[mySeat].points : null,
              winnerSeat: data.state.winnerSeat,
              totalPlies: data.state.moves.length,
              transcriptHash: data.state.transcriptHash ?? null,
            })
          } else {
            document.body.dataset.state = 'playing'
          }

          set({
            gameState: data.state,
            participants: data.participants,
            turnStartedAtMs: data.turnStartedAtMs ?? Date.now(),
            serverClockOffsetMs: offset,
            chatEnabled: data.chatEnabled ?? true,
            chatMessages: data.chatMessages ?? [],
            selectedSquare: null,
            localMatchHistory: nextHistory,
          })
        }
      } catch {
        // Ignore non-JSON frame
      }
    }

    ws.onclose = () => {
      const state = get()
      if (state.screen !== 'match') return
      set({ connectionStatus: 'disconnected' })
      const timer = window.setTimeout(() => {
        if (get().screen === 'match') {
          get().connectToRoom({ ...params, autoFillBots: false })
        }
      }, 1500)
      set({ reconnectTimer: timer })
    }

    set({ ws })
  },

  disconnectRoom: () => {
    const { ws, reconnectTimer } = get()
    if (reconnectTimer) window.clearTimeout(reconnectTimer)
    if (ws) {
      ws.onclose = null
      ws.close()
    }
    document.body.dataset.state = 'title'
    set({
      screen: 'lobby',
      activeDrawer: 'none',
      ws: null,
      reconnectTimer: null,
      roomCode: null,
      mySeat: null,
      gameState: null,
      participants: null,
      selectedSquare: null,
      connectionStatus: 'disconnected',
      errorMessage: null,
    })
  },

  emitRoll: () => {
    const ws = get().ws
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'ROLL' }))
    }
  },

  emitMove: (from, to, promotion) => {
    const ws = get().ws
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'MOVE', from, to, promotion }))
    }
  },

  emitPass: () => {
    const ws = get().ws
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'PASS' }))
    }
  },

  emitFillBots: () => {
    const ws = get().ws
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'FILL_BOTS' }))
    }
  },

  emitChat: (text) => {
    const ws = get().ws
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'CHAT', text }))
    }
  },
}))
