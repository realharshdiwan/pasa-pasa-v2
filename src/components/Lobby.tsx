import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  BookOpen,
  Crown,
  GraduationCap,
  Palette,
  Play,
  Radar,
  Settings,
  Shield,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  applyMove,
  createInitialGameState,
  type QueueType,
  type RuleEngine,
  type TimeControlType,
} from '@pasa/engine'
import lobbyDioramaUrl from '../assets/images/lobby_sabha_diorama_1796399860150.jpg'
import { useMatchStore } from '../store/matchStore'
import {
  ATELIER_CATALOG,
  BOARD_THEME_PALETTES,
  type BoardThemeId,
  type StickSkinId,
} from '../utils/cosmetics'
import { isAudioMuted, setAudioMuted } from '../utils/sound'
import AtelierStore from './AtelierStore'
import BoardView from './Board'
import CommanderDrawer, { type CommanderTab } from './CommanderDrawer'
import RankingsDrawer from './RankingsDrawer'
import RulesDrawer from './RulesDrawer'
import SlideOverDrawer from './SlideOverDrawer'
import CommanderCrest from './game-ui/CommanderCrest'
import GameBrandMark from './game-ui/GameBrandMark'
import GameButton from './game-ui/GameButton'
import GameSlab from './game-ui/GameSlab'

function createLobbyShowcaseState() {
  let state = createInitialGameState({
    matchId: 'lobby-showcase',
    ruleEngine: 'sabha_diceless',
    queueType: '2v2_alliance',
    isRanked: false,
  })
  state = applyMove(state, 'red', { row: 0, col: 0 }, { row: 2, col: 2 })
  state = applyMove(state, 'blue', { row: 1, col: 7 }, { row: 2, col: 5 })
  state = applyMove(state, 'yellow', { row: 6, col: 4 }, { row: 5, col: 4 })
  state = applyMove(state, 'green', { row: 7, col: 0 }, { row: 5, col: 2 })
  return state
}

export default function Lobby() {
  const myPlayerId = useMatchStore((s) => s.myPlayerId)
  const myUsername = useMatchStore((s) => s.myUsername)
  const equippedLoadout = useMatchStore((s) => s.equippedLoadout)
  const ownedCosmetics = useMatchStore((s) => s.ownedCosmetics)
  const activeDrawer = useMatchStore((s) => s.activeDrawer)
  const setScreen = useMatchStore((s) => s.setScreen)
  const openDrawer = useMatchStore((s) => s.openDrawer)
  const closeDrawer = useMatchStore((s) => s.closeDrawer)
  const openAcademy = useMatchStore((s) => s.openAcademy)
  const setLoadout = useMatchStore((s) => s.setLoadout)
  const connectToRoom = useMatchStore((s) => s.connectToRoom)

  const [ruleEngine, setRuleEngine] = useState<RuleEngine>('classic_dice')
  const [queueType, setQueueType] = useState<QueueType>('4p_rapid')
  const [timeControlType, setTimeControlType] = useState<TimeControlType>('fischer_5_3')
  const [roomCodeInput, setRoomCodeInput] = useState('')
  const [commanderTab, setCommanderTab] = useState<CommanderTab>('profile')
  const [isQueued, setIsQueued] = useState(false)
  const [queueCounts, setQueueCounts] = useState<Record<string, number>>({})
  const [queueNotice, setQueueNotice] = useState<string | null>(null)
  const [muted, setMuted] = useState(() => isAudioMuted())

  const showcaseState = useMemo(() => createLobbyShowcaseState(), [])

  const refreshQueueStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/matchmaker/status')
      if (!res.ok) return
      const data = (await res.json()) as { queues?: Record<string, number> }
      if (data.queues) setQueueCounts(data.queues)
    } catch {
      // Ignore background queue poll error
    }
  }, [])

  useEffect(() => {
    void refreshQueueStatus()
    const timer = window.setInterval(() => {
      void refreshQueueStatus()
    }, isQueued ? 2500 : 10000)
    return () => window.clearInterval(timer)
  }, [isQueued, refreshQueueStatus])

  const handleOpenCommander = (tab: CommanderTab) => {
    setCommanderTab(tab)
    openDrawer('commander')
  }

  const handleStartInstantMatch = useCallback(async () => {
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ruleEngine,
        queueType,
        timeControlType,
        isRanked: queueType !== 'custom',
      }),
    })
    const created = (await res.json()) as {
      roomCode: string
      matchId: string
    }
    connectToRoom({
      roomCode: created.roomCode,
      matchId: created.matchId,
      ruleEngine,
      queueType,
      timeControlType,
      isRanked: queueType !== 'custom',
      autoFillBots: true,
    })
  }, [connectToRoom, queueType, ruleEngine, timeControlType])

  const handleCreatePrivateRoom = useCallback(async () => {
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ruleEngine,
        queueType,
        timeControlType,
        isRanked: queueType !== 'custom',
      }),
    })
    const created = (await res.json()) as { roomCode: string; matchId: string }
    connectToRoom({
      roomCode: created.roomCode,
      matchId: created.matchId,
      ruleEngine,
      queueType,
      timeControlType,
      isRanked: queueType !== 'custom',
      autoFillBots: false,
    })
  }, [connectToRoom, queueType, ruleEngine, timeControlType])

  const handleJoinRoomCode = useCallback(() => {
    const code = roomCodeInput.trim().toUpperCase()
    if (!code) return
    connectToRoom({
      roomCode: code,
      ruleEngine,
      queueType,
      timeControlType,
      isRanked: queueType !== 'custom',
      autoFillBots: false,
    })
  }, [connectToRoom, queueType, roomCodeInput, ruleEngine, timeControlType])

  const handleEnqueueMatchmaking = useCallback(async () => {
    if (queueType === 'custom') return
    setIsQueued(true)
    setQueueNotice('Scanning Sabha tables for 3 opponents…')
    const res = await fetch('/api/matchmaker/enqueue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: myPlayerId,
        username: myUsername,
        elo: 1200,
        ruleEngine,
        queueType,
        timeControlType,
      }),
    })
    const data = (await res.json()) as {
      matched: boolean
      ticket?: { roomCode: string; matchId: string }
      queues?: Record<string, number>
    }
    if (data.queues) setQueueCounts(data.queues)
    if (data.matched && data.ticket) {
      setIsQueued(false)
      setQueueNotice(null)
      connectToRoom({
        roomCode: data.ticket.roomCode,
        matchId: data.ticket.matchId,
        ruleEngine,
        queueType,
        timeControlType,
        isRanked: true,
        autoFillBots: false,
      })
    } else {
      const count = data.queues?.[`${ruleEngine}:${queueType}`] ?? 1
      setQueueNotice(`In ranked queue (${count}/4 commanders ready) — or start an Instant Match`)
    }
  }, [connectToRoom, myPlayerId, myUsername, queueType, ruleEngine, timeControlType])

  const handleCancelQueue = useCallback(async () => {
    try {
      const res = await fetch('/api/matchmaker/dequeue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: myPlayerId }),
      })
      const data = (await res.json()) as { queues?: Record<string, number> }
      if (data.queues) setQueueCounts(data.queues)
    } finally {
      setIsQueued(false)
      setQueueNotice(null)
    }
  }, [myPlayerId])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeDrawer !== 'none') return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        void handleStartInstantMatch()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeDrawer, handleStartInstantMatch])

  const activePreset =
    ruleEngine === 'classic_dice' && queueType === '4p_rapid' && timeControlType === 'fischer_5_3'
      ? 'solo'
      : ruleEngine === 'sabha_diceless' && queueType === '4p_rapid'
        ? 'sabha'
        : ruleEngine === 'sabha_diceless' && queueType === '2v2_alliance'
          ? 'alliance'
          : null

  const ownedBoards = ATELIER_CATALOG.filter(
    (c) => c.category === 'board_theme' && ownedCosmetics.includes(c.id),
  )
  const ownedSticks = ATELIER_CATALOG.filter(
    (c) => c.category === 'stick_skin' && ownedCosmetics.includes(c.id),
  )

  const currentQueueKey = `${ruleEngine}:${queueType}`
  const activeQueueCount = queueCounts[currentQueueKey] ?? 0
  const totalQueuedAll = Object.values(queueCounts).reduce((sum, n) => sum + n, 0)

  return (
    <main className="arena-backdrop relative min-h-screen pb-24 text-[#FFF9EE] lg:pb-6">
      {/* DOM Layer 1: Non-Interactive Courtyard Diorama Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center opacity-34"
        style={{ backgroundImage: `url(${lobbyDioramaUrl})` }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_78%_68%_at_50%_42%,rgba(21,18,16,0.44),rgba(13,10,8,0.94))]"
      />

      {/* Periphery Top Shell (<= 60px, clean single-row controls) */}
      <header className="relative z-20 border-b-2 border-[#2D241C] bg-[#181411]/95">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <GameBrandMark compact />

            {/* Top-Left Commander Profile Badge */}
            <button
              type="button"
              onClick={() => handleOpenCommander('profile')}
              aria-label="Open Commander Profile"
              className="flex min-h-[44px] min-w-0 items-center gap-2 rounded-xl border-2 border-[#3E332A] bg-[#241D18] px-2 py-1 text-left transition hover:border-[#F7C744] sm:gap-2.5 sm:px-3 sm:py-1.5"
            >
              <CommanderCrest seat="red" size="sm" />
              <div className="min-w-0 overflow-hidden">
                <div className="hidden text-[10px] font-extrabold uppercase tracking-wider text-[#D7A859] sm:block">
                  Commander
                </div>
                <div className="max-w-[92px] truncate font-display text-xs font-extrabold text-[#FFF9EE] sm:max-w-[140px] sm:text-sm">
                  {myUsername}
                </div>
              </div>
            </button>
          </div>

          {/* Top-Right Single-Row Utility Navigation */}
          <nav aria-label="Primary navigation" className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setScreen('tournaments')}
              className="hidden min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#3E332A] bg-[#241D18] px-3 py-1.5 text-xs font-extrabold text-[#FFF9EE] transition hover:border-[#F7C744] hover:text-[#FFD35A] lg:flex"
            >
              <Trophy className="h-3.5 w-3.5 text-[#F6B92B]" />
              <span>Sabha Arena</span>
            </button>

            <button
              type="button"
              onClick={() => openDrawer('rankings')}
              className="hidden min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#3E332A] bg-[#241D18] px-3 py-1.5 text-xs font-extrabold text-[#FFF9EE] transition hover:border-[#F7C744] hover:text-[#FFD35A] lg:flex"
            >
              <BarChart3 className="h-3.5 w-3.5 text-[#FFD35A]" />
              <span>Rankings</span>
            </button>

            <button
              type="button"
              onClick={() => openDrawer('atelier')}
              className="hidden min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#3E332A] bg-[#241D18] px-3 py-1.5 text-xs font-extrabold text-[#FFF9EE] transition hover:border-[#F7C744] hover:text-[#FFD35A] lg:flex"
            >
              <Palette className="h-3.5 w-3.5 text-[#E04842]" />
              <span>Atelier</span>
            </button>

            <button
              type="button"
              onClick={() => openDrawer('rules')}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#3E332A] bg-[#241D18] px-2.5 py-1.5 text-xs font-extrabold text-[#FFF9EE] transition hover:border-[#F7C744] hover:text-[#FFD35A] lg:min-h-[42px] lg:px-3"
              aria-label="Rules"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#2EB374]" />
              <span className="hidden sm:inline">Rules</span>
            </button>

            <button
              type="button"
              onClick={openAcademy}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#3E332A] bg-[#241D18] px-2.5 py-1.5 text-xs font-extrabold text-[#FFF9EE] transition hover:border-[#F7C744] hover:text-[#FFD35A] lg:min-h-[42px] lg:px-3"
              aria-label="Academy"
            >
              <GraduationCap className="h-3.5 w-3.5 text-[#D7A859]" />
              <span className="hidden sm:inline">Academy</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenCommander('settings')}
              aria-label="Open Settings"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-[#3E332A] bg-[#241D18] text-[#D7C9B5] transition hover:border-[#F7C744] hover:text-[#FFF9EE] lg:min-h-[42px] lg:min-w-[42px]"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !muted
                setAudioMuted(next)
                setMuted(next)
              }}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-[#3E332A] bg-[#241D18] text-[#D7C9B5] transition hover:border-[#F7C744] hover:text-[#FFF9EE] lg:min-h-[42px] lg:min-w-[42px]"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </nav>
        </div>
      </header>

      {/* HeroLobbyStage */}
      <div className="relative z-10 mx-auto flex max-w-[1380px] flex-col gap-5 px-4 py-5 sm:px-6 lg:py-6">
        {/* Queue Radar Banner */}
        {(isQueued || queueNotice || totalQueuedAll > 0) && (
          <GameSlab
            surface="dark"
            data-testid="queue-radar-banner"
            className="flex flex-wrap items-center justify-between gap-3 border-[#F7C744]/65 px-4 py-2.5 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <Radar className="h-4 w-4 shrink-0 text-[#2EB374]" />
              <span className="font-bold text-[#FFF9EE]">
                {queueNotice ??
                  `Live Queue Radar · ${activeQueueCount}/4 in current ladder (${totalQueuedAll} searching)`}
              </span>
            </div>
            {isQueued && (
              <GameButton variant="crimson" size="sm" onClick={() => void handleCancelQueue()}>
                <X className="h-3.5 w-3.5" />
                <span>Cancel Queue</span>
              </GameButton>
            )}
          </GameSlab>
        )}

        {/* Asymmetric Diorama Stage: Centerpiece Board Hero + Periphery Pods */}
        <div className="grid grid-cols-1 items-center gap-6 lg:min-h-[calc(100vh-140px)] lg:grid-cols-12">
          {/* Bottom-Left / Left Column: Mode Selector Pod */}
          <GameSlab surface="dark" className="order-2 flex flex-col gap-4 p-5 lg:order-1 lg:col-span-4">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#F6B92B]">
                Chaturaji Battle Modes
              </p>
              <h1 className="mt-0.5 font-display text-2xl font-extrabold leading-tight text-[#FFF9EE]">
                Command Four Armies
              </h1>
            </div>

            {/* Preset Quick Switcher */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border-2 border-[#3E332A] bg-[#171310] p-1">
              <button
                type="button"
                onClick={() => {
                  setRuleEngine('classic_dice')
                  setQueueType('4p_rapid')
                  setTimeControlType('fischer_5_3')
                }}
                className={`min-h-[44px] rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition ${
                  activePreset === 'solo'
                    ? 'bg-[#3C3128] text-[#FFD35A]'
                    : 'text-[#B3A693] hover:text-[#FFF9EE]'
                }`}
              >
                Solo Skirmish
              </button>
              <button
                type="button"
                onClick={() => {
                  setRuleEngine('sabha_diceless')
                  setQueueType('4p_rapid')
                  setTimeControlType('fischer_5_3')
                }}
                className={`min-h-[44px] rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition ${
                  activePreset === 'sabha'
                    ? 'bg-[#3C3128] text-[#FFD35A]'
                    : 'text-[#B3A693] hover:text-[#FFF9EE]'
                }`}
              >
                Sabha Strategy
              </button>
              <button
                type="button"
                onClick={() => {
                  setRuleEngine('sabha_diceless')
                  setQueueType('2v2_alliance')
                  setTimeControlType('fischer_5_3')
                }}
                className={`min-h-[44px] rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition ${
                  activePreset === 'alliance'
                    ? 'bg-[#3C3128] text-[#FFD35A]'
                    : 'text-[#B3A693] hover:text-[#FFF9EE]'
                }`}
              >
                2v2 Ranked
              </button>
            </div>

            {/* Rule Engine Selector */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRuleEngine('classic_dice')}
                className={`flex min-h-[76px] flex-col items-start gap-1 rounded-2xl border-2 p-3 text-left transition ${
                  ruleEngine === 'classic_dice'
                    ? 'border-[#F7C744] bg-[#362B19] shadow-[0_3px_0_#14100D]'
                    : 'border-[#3E332A] bg-[#1B1612] hover:border-[#8C7A63]'
                }`}
              >
                <span className="flex items-center gap-1.5 font-display text-xs font-extrabold text-[#FFF9EE] sm:text-sm">
                  <Swords className="h-4 w-4 text-[#F6B92B]" />
                  Classic Pashaka
                </span>
                <span className="text-[11px] leading-snug text-[#C2B5A2]">
                  Oblong stick (2–5) + Raja Override
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRuleEngine('sabha_diceless')}
                className={`flex min-h-[76px] flex-col items-start gap-1 rounded-2xl border-2 p-3 text-left transition ${
                  ruleEngine === 'sabha_diceless'
                    ? 'border-[#F7C744] bg-[#362B19] shadow-[0_3px_0_#14100D]'
                    : 'border-[#3E332A] bg-[#1B1612] hover:border-[#8C7A63]'
                }`}
              >
                <span className="flex items-center gap-1.5 font-display text-xs font-extrabold text-[#FFF9EE] sm:text-sm">
                  <Crown className="h-4 w-4 text-[#2EB374]" />
                  Sabha Diceless
                </span>
                <span className="text-[11px] leading-snug text-[#C2B5A2]">
                  Pure calculation · move any unit
                </span>
              </button>
            </div>

            {/* Format & Clock Controls */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#3E332A] bg-[#171310] p-1">
                <button
                  type="button"
                  onClick={() => setQueueType('2v2_alliance')}
                  className={`flex min-h-[44px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-extrabold ${
                    queueType === '2v2_alliance'
                      ? 'bg-[#3A3028] text-[#FFF9EE]'
                      : 'text-[#9E9180] hover:text-[#FFF9EE]'
                  }`}
                >
                  <Shield className="h-3 w-3 text-[#F6B92B]" />
                  <span>2v2</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQueueType('4p_rapid')}
                  className={`flex min-h-[44px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-extrabold ${
                    queueType === '4p_rapid'
                      ? 'bg-[#3A3028] text-[#FFF9EE]'
                      : 'text-[#9E9180] hover:text-[#FFF9EE]'
                  }`}
                >
                  <Users className="h-3 w-3 text-[#2EB374]" />
                  <span>4P FFA</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#3E332A] bg-[#171310] p-1">
                <button
                  type="button"
                  onClick={() => setTimeControlType('fischer_5_3')}
                  className={`min-h-[44px] rounded-lg px-2 font-mono text-[11px] font-bold tabular-nums ${
                    timeControlType === 'fischer_5_3'
                      ? 'bg-[#3A3028] text-[#FFD35A]'
                      : 'text-[#9E9180] hover:text-[#FFF9EE]'
                  }`}
                >
                  5+3
                </button>
                <button
                  type="button"
                  onClick={() => setTimeControlType('blitz_30s')}
                  className={`min-h-[44px] rounded-lg px-2 font-mono text-[11px] font-bold tabular-nums ${
                    timeControlType === 'blitz_30s'
                      ? 'bg-[#3A3028] text-[#FFD35A]'
                      : 'text-[#9E9180] hover:text-[#FFF9EE]'
                  }`}
                >
                  30s Blitz
                </button>
              </div>
            </div>
          </GameSlab>

          {/* Hero Centerpiece: Live 2.5D Sculpted Ashtapada Stage */}
          <div className="order-1 flex flex-col items-center gap-3 lg:order-2 lg:col-span-4">
            <BoardView
              gameState={showcaseState}
              mySeat="red"
              boardTheme={equippedLoadout.boardTheme}
              pieceSet={equippedLoadout.pieceSet}
              flourish={equippedLoadout.flourish}
              maxSize={410}
              selectedSquare={null}
              onSelectSquare={() => {}}
              onCommitMove={() => {}}
            />

            {/* Compact Loadout Swatch Strip */}
            <GameSlab
              surface="dark"
              className="flex w-full max-w-[410px] items-center justify-between gap-2 px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                {ownedBoards.map((b) => {
                  const pal = BOARD_THEME_PALETTES[b.id as BoardThemeId]
                  const active = equippedLoadout.boardTheme === b.id
                  return (
                    <button
                      key={b.id}
                      type="button"
                      title={`Equip ${b.name}`}
                      aria-label={`Equip ${b.name}`}
                      onClick={() => setLoadout({ boardTheme: b.id as BoardThemeId })}
                      className={`grid h-7 w-7 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden rounded-md border-2 ${
                        active ? 'border-[#F7C744]' : 'border-[#3E332A]'
                      }`}
                    >
                      <span style={{ backgroundColor: pal.light }} />
                      <span style={{ backgroundColor: pal.dark }} />
                      <span style={{ backgroundColor: pal.dark }} />
                      <span style={{ backgroundColor: pal.light }} />
                    </button>
                  )
                })}
                <span className="truncate text-[11px] font-bold text-[#C2B5A2]">
                  {ATELIER_CATALOG.find((c) => c.id === equippedLoadout.boardTheme)?.name ??
                    'Classic Sandstone'}
                </span>
                {ownedSticks.length > 1 && (
                  <select
                    aria-label="Pashaka stick skin"
                    value={equippedLoadout.stickSkin}
                    onChange={(e) => setLoadout({ stickSkin: e.target.value as StickSkinId })}
                    className="ml-1 min-h-[36px] rounded-lg border border-[#3E332A] bg-[#241D18] px-2 py-1 text-[11px] font-bold text-[#FFF9EE]"
                  >
                    {ownedSticks.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <button
                type="button"
                onClick={() => openDrawer('atelier')}
                className="flex min-h-[36px] shrink-0 items-center gap-1 text-xs font-extrabold text-[#FFD35A] hover:underline"
              >
                <Palette className="h-3.5 w-3.5" />
                <span>Atelier</span>
              </button>
            </GameSlab>
          </div>

          {/* Bottom-Right / Right Column: Action Launch Pod & Arena Shortcuts */}
          <GameSlab surface="dark" className="order-3 flex flex-col gap-4 p-5 lg:col-span-4">
            <div className="space-y-3">
              <GameButton
                variant="gold"
                size="lg"
                data-start="true"
                onClick={() => void handleStartInstantMatch()}
                className="w-full"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play Match</span>
              </GameButton>

              <div className="grid grid-cols-2 gap-2.5">
                <GameButton
                  variant="emerald"
                  size="md"
                  onClick={() => void handleEnqueueMatchmaking()}
                >
                  <span>Ranked Queue</span>
                </GameButton>

                <GameButton
                  variant="slate"
                  size="md"
                  onClick={() => void handleCreatePrivateRoom()}
                >
                  <span>Private Room</span>
                </GameButton>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-[#382E26] pt-3">
              <input
                type="text"
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                placeholder="Enter 6-char room code"
                maxLength={8}
                aria-label="Room code"
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3 py-1.5 font-mono text-xs uppercase text-[#FFF9EE] placeholder:text-[#8E8171] focus:border-[#F7C744] focus:outline-none"
              />
              <GameButton
                variant="slate"
                size="md"
                onClick={handleJoinRoomCode}
                disabled={!roomCodeInput.trim()}
              >
                Join Room
              </GameButton>
            </div>

            <div className="grid grid-cols-2 gap-2.5 border-t border-[#382E26] pt-3">
              <button
                type="button"
                onClick={() => setScreen('tournaments')}
                className="flex min-h-[52px] items-center justify-between rounded-xl border-2 border-[#3E332A] bg-[#191411] px-3 py-2 text-left transition hover:border-[#F7C744]"
              >
                <div>
                  <div className="font-display text-xs font-extrabold text-[#FFF9EE]">
                    Sabha Arena
                  </div>
                  <div className="text-[11px] text-[#B3A693]">Free Cups · USDC</div>
                </div>
                <Trophy className="h-4 w-4 shrink-0 text-[#F6B92B]" />
              </button>

              <button
                type="button"
                onClick={() => openDrawer('rankings')}
                className="flex min-h-[52px] items-center justify-between rounded-xl border-2 border-[#3E332A] bg-[#191411] px-3 py-2 text-left transition hover:border-[#F7C744]"
              >
                <div>
                  <div className="font-display text-xs font-extrabold text-[#FFF9EE]">
                    Rankings
                  </div>
                  <div className="text-[11px] text-[#B3A693]">Elo Ladders</div>
                </div>
                <BarChart3 className="h-4 w-4 shrink-0 text-[#2EB374]" />
              </button>
            </div>

            <p className="hidden text-center text-[11px] text-[#9E9180] lg:block">
              Press Enter or Space to launch an instant 4-player battle
            </p>
          </GameSlab>
        </div>
      </div>

      {/* Bottom Mobile / Tablet Native Game Dock (< lg, compact <= 62px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t-2 border-[#3E332A] bg-[#181411] px-1 py-1.5 lg:hidden"
      >
        <button
          type="button"
          onClick={() => void handleStartInstantMatch()}
          className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 text-[10px] font-extrabold text-[#FFD35A]"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Play</span>
        </button>
        <button
          type="button"
          onClick={() => setScreen('tournaments')}
          className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[#D7C9B5]"
        >
          <Trophy className="h-4 w-4 text-[#F6B92B]" />
          <span>Arena</span>
        </button>
        <button
          type="button"
          onClick={() => openDrawer('rankings')}
          className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[#D7C9B5]"
        >
          <BarChart3 className="h-4 w-4 text-[#2EB374]" />
          <span>Rankings</span>
        </button>
        <button
          type="button"
          onClick={() => openDrawer('atelier')}
          className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[#D7C9B5]"
        >
          <Palette className="h-4 w-4 text-[#E04842]" />
          <span>Atelier</span>
        </button>
        <button
          type="button"
          onClick={() => handleOpenCommander('profile')}
          className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[#D7C9B5]"
        >
          <CommanderCrest seat="red" size="sm" />
          <span>Profile</span>
        </button>
      </nav>

      {/* Slide-Over Drawers */}
      <CommanderDrawer
        open={activeDrawer === 'commander'}
        initialTab={commanderTab}
        onClose={closeDrawer}
      />

      <RankingsDrawer open={activeDrawer === 'rankings'} onClose={closeDrawer} />

      <SlideOverDrawer
        open={activeDrawer === 'atelier'}
        onClose={closeDrawer}
        title="Pasa Atelier"
        subtitle="Board materials, Pashaka sticks & 3D piece finishes · Zero-pay-to-win"
        maxWidthClass="max-w-4xl"
      >
        <AtelierStore embeddedDrawer />
      </SlideOverDrawer>

      <RulesDrawer
        open={activeDrawer === 'rules'}
        onClose={closeDrawer}
        onLaunchAcademy={openAcademy}
      />
    </main>
  )
}
