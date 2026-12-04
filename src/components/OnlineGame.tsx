import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crown,
  LogOut,
  RotateCcw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Swords,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  TURN_ORDER,
  applyMove,
  applyPassTurn,
  canPassTurn,
  createInitialGameState,
  type Board,
  type PlayerColor,
} from '@pasa/engine'
import courtyardBackdropUrl from '../assets/images/courtyard_arena_surround_1796399861351.jpg'
import victoryFanfareUrl from '../assets/images/victory_fanfare_stage_1796399862264.jpg'
import { useMatchStore } from '../store/matchStore'
import { getCornerSeatMapping, getRotationStepsForSeat } from '../utils/boardRotation'
import { computeLiveSeatRanks } from '../utils/boardEffects'
import { PLAYER_COLORS, PLAYER_LABELS } from '../utils/cosmetics'
import {
  computeSeatScoreBreakdowns,
  computeTeamTotals,
  deriveLatestEventCallout,
  getClockSemanticState,
} from '../utils/gameEvents'
import {
  deriveSeatAchievements,
  verifyMatchTranscript,
  type TranscriptVerificationResult,
} from '../utils/matchVerification'
import { isAudioMuted, playPassTurnSound, setAudioMuted } from '../utils/sound'
import BoardView from './Board'
import MiniaturePreview from './MiniaturePreview'
import PashakaStick from './PashakaStick'
import RulesDrawer from './RulesDrawer'
import SabhaTurnBanner from './SabhaTurnBanner'
import CommanderCrest from './game-ui/CommanderCrest'
import CornerPlayerPlaque from './game-ui/CornerPlayerPlaque'
import GameBrandMark from './game-ui/GameBrandMark'
import GameButton from './game-ui/GameButton'
import GameSlab from './game-ui/GameSlab'
import TacticalBannerOverlay from './game-ui/TacticalBannerOverlay'

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${min}:${String(sec).padStart(2, '0')}`
}

export default function OnlineGame() {
  const roomCode = useMatchStore((s) => s.roomCode)
  const mySeat = useMatchStore((s) => s.mySeat)
  const gameState = useMatchStore((s) => s.gameState)
  const participants = useMatchStore((s) => s.participants)
  const turnStartedAtMs = useMatchStore((s) => s.turnStartedAtMs)
  const serverClockOffsetMs = useMatchStore((s) => s.serverClockOffsetMs)
  const chatEnabled = useMatchStore((s) => s.chatEnabled)
  const chatMessages = useMatchStore((s) => s.chatMessages)
  const selectedSquare = useMatchStore((s) => s.selectedSquare)
  const errorMessage = useMatchStore((s) => s.errorMessage)
  const connectionStatus = useMatchStore((s) => s.connectionStatus)
  const equippedLoadout = useMatchStore((s) => s.equippedLoadout)
  const autoRotateBoard = useMatchStore((s) => s.autoRotateBoard)

  const selectSquare = useMatchStore((s) => s.selectSquare)
  const clearError = useMatchStore((s) => s.clearError)
  const disconnectRoom = useMatchStore((s) => s.disconnectRoom)
  const toggleAutoRotateBoard = useMatchStore((s) => s.toggleAutoRotateBoard)
  const emitRoll = useMatchStore((s) => s.emitRoll)
  const emitMove = useMatchStore((s) => s.emitMove)
  const emitPass = useMatchStore((s) => s.emitPass)
  const emitFillBots = useMatchStore((s) => s.emitFillBots)
  const emitChat = useMatchStore((s) => s.emitChat)

  const [nowMs, setNowMs] = useState(() => Date.now())
  const [muted, setMuted] = useState(() => isAudioMuted())
  const [chatInput, setChatInput] = useState('')
  const [copiedCode, setCopiedCode] = useState(false)
  const [copiedHash, setCopiedHash] = useState(false)
  const [replayPly, setReplayPly] = useState<number | null>(null)
  const [feedTab, setFeedTab] = useState<'transcript' | 'comms'>('transcript')
  const [rulesOpen, setRulesOpen] = useState(false)
  const [manualProof, setManualProof] = useState<TranscriptVerificationResult | null>(null)

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    setManualProof(null)
  }, [gameState?.matchId, gameState?.transcriptHash])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'm' || e.key === 'M') {
        const next = !isAudioMuted()
        setAudioMuted(next)
        setMuted(next)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const replayBoard: Board | null = useMemo(() => {
    if (replayPly === null || !gameState) return null
    let sim = createInitialGameState({
      matchId: gameState.matchId,
      ruleEngine: gameState.ruleEngine,
      queueType: gameState.queueType,
      isRanked: gameState.isRanked,
      timeControl: gameState.timeControl,
    })
    const targetMoves = gameState.moves.slice(0, replayPly)
    for (const m of targetMoves) {
      if (m.dieRoll !== null && sim.ruleEngine === 'classic_dice') {
        sim = { ...sim, currentRoll: m.dieRoll }
      }
      if (m.actionType === 'pass') {
        sim = applyPassTurn(sim, m.seat, 0)
      } else if (m.from && m.to) {
        sim = applyMove(sim, m.seat, m.from, m.to, {
          promotionPiece: m.promotedTo ?? undefined,
          actionType: m.actionType === 'timeout_random' ? 'timeout_random' : 'move',
        })
      }
    }
    return sim.board
  }, [gameState, replayPly])

  const seatNames = useMemo(() => {
    if (!participants) return undefined
    return {
      red: participants.red.username || 'Red',
      blue: participants.blue.username || 'Blue',
      yellow: participants.yellow.username || 'Yellow',
      green: participants.green.username || 'Green',
    }
  }, [participants])

  const latestEvent = useMemo(
    () => (gameState ? deriveLatestEventCallout(gameState, seatNames) : null),
    [gameState, seatNames],
  )

  const scoreBreakdowns = useMemo(
    () => (gameState?.phase === 'finished' ? computeSeatScoreBreakdowns(gameState) : []),
    [gameState],
  )

  const teamTotals = useMemo(
    () => (gameState ? computeTeamTotals(gameState) : { red_yellow: 0, blue_green: 0 }),
    [gameState],
  )

  const liveRanks = useMemo(
    () => (gameState ? computeLiveSeatRanks(gameState.players) : { red: 1, blue: 2, yellow: 3, green: 4 }),
    [gameState],
  )

  if (!gameState || !participants) {
    return (
      <main className="arena-backdrop relative flex min-h-screen flex-col items-center justify-center gap-5 p-6 text-[#FFF9EE]">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center opacity-30"
          style={{ backgroundImage: `url(${courtyardBackdropUrl})` }}
        />
        <div className="relative z-10 flex flex-col items-center gap-4">
          <GameBrandMark />
          <p className="font-display text-xl font-extrabold">
            Entering Battle Table {roomCode}…
          </p>
          <GameButton variant="slate" size="md" onClick={disconnectRoom}>
            Return to Lobby
          </GameButton>
        </div>
      </main>
    )
  }

  const rotationSteps = getRotationStepsForSeat(mySeat, autoRotateBoard)
  const cornerMapping = getCornerSeatMapping(rotationSteps)

  const serverNow = nowMs + serverClockOffsetMs
  const allAssigned = TURN_ORDER.every((s) => participants[s].playerId !== '')
  const activeElapsed =
    gameState.phase === 'playing' && allAssigned
      ? Math.max(0, serverNow - turnStartedAtMs)
      : 0

  const getSeatRemainingMs = (seat: PlayerColor): number => {
    const base = gameState.players[seat].remainingMs
    if (seat === gameState.currentTurn && gameState.phase === 'playing') {
      return Math.max(0, base - activeElapsed)
    }
    return base
  }

  const isMyTurn = gameState.phase === 'playing' && mySeat === gameState.currentTurn
  const passAllowed = isMyTurn && canPassTurn(gameState)
  const activeClockRatio =
    gameState.timeControl.initialMs > 0
      ? getSeatRemainingMs(gameState.currentTurn) / gameState.timeControl.initialMs
      : 1

  const totalTeamPoints = teamTotals.red_yellow + teamTotals.blue_green
  const redYellowPct =
    totalTeamPoints > 0
      ? Math.max(12, Math.min(88, Math.round((teamTotals.red_yellow / totalTeamPoints) * 100)))
      : 50

  const handleToggleMute = () => {
    const next = !muted
    setAudioMuted(next)
    setMuted(next)
  }

  const handleCopyRoomCode = () => {
    if (!roomCode) return
    void navigator.clipboard?.writeText(roomCode)
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 1800)
  }

  const handleCopyTranscriptHash = () => {
    if (!gameState.transcriptHash) return
    void navigator.clipboard?.writeText(gameState.transcriptHash)
    setCopiedHash(true)
    window.setTimeout(() => setCopiedHash(false), 1800)
  }

  const handleRunTranscriptVerification = () => {
    setManualProof(verifyMatchTranscript(gameState))
  }

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatInput.trim()) return
    emitChat(chatInput)
    setChatInput('')
  }

  const renderPlaque = (seat: PlayerColor, align: 'left' | 'right') => {
    const p = participants[seat]
    const ps = gameState.players[seat]
    const isActive = gameState.phase === 'playing' && gameState.currentTurn === seat
    const isMe = mySeat === seat
    const remainingMs = getSeatRemainingMs(seat)
    const clockState = getClockSemanticState({
      isActive,
      isEliminated: ps.isEliminated,
      forfeited: ps.forfeited,
      remainingMs,
    })

    const graceRemainingSec =
      !p.connected && p.graceExpiresAtMs
        ? Math.max(0, Math.ceil((p.graceExpiresAtMs - serverNow) / 1000))
        : null

    return (
      <CornerPlayerPlaque
        key={seat}
        seat={seat}
        username={p.username}
        isMe={isMe}
        isActive={isActive}
        isEliminated={ps.isEliminated}
        forfeited={ps.forfeited}
        points={ps.points}
        liveRank={liveRanks[seat]}
        team={ps.team}
        queueType={gameState.queueType}
        graceRemainingSec={graceRemainingSec}
        clockState={clockState}
        clockLabel={formatClock(remainingMs)}
        align={align}
      />
    )
  }

  const isMyVictory =
    gameState.phase === 'finished' &&
    mySeat !== null &&
    (gameState.queueType === '2v2_alliance'
      ? gameState.winningTeam === gameState.players[mySeat].team
      : gameState.players[mySeat].placement === 1)

  const podiumHeadline =
    gameState.queueType === '2v2_alliance' && gameState.winningTeam
      ? gameState.winningTeam === 'red_yellow'
        ? 'Sun Pact Victory (Red + Yellow)'
        : 'River Pact Victory (Blue + Green)'
      : gameState.winnerSeat
        ? `${participants[gameState.winnerSeat].username} Wins`
        : 'Match Concluded'

  const podiumEyebrow =
    mySeat !== null
      ? isMyVictory
        ? gameState.queueType === '2v2_alliance'
          ? 'Alliance Victory'
          : 'Victory'
        : 'Defeat · Final Standings'
      : 'Sabha Verdict'

  return (
    <main className="arena-backdrop relative min-h-screen text-[#FFF9EE]">
      {/* DOM Layer 1: Non-Interactive Courtyard Architectural Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center opacity-28"
        style={{ backgroundImage: `url(${courtyardBackdropUrl})` }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_75%_65%_at_50%_40%,rgba(21,18,16,0.52),rgba(14,11,9,0.94))]"
      />

      {/* Sleek Sticky Arena Header Strip (<= 54px desktop, 44px mobile touch targets) */}
      <header className="sticky top-0 z-30 border-b-2 border-[#2D241C] bg-[#181411]">
        <div className="mx-auto flex h-[54px] max-w-[1400px] items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <GameBrandMark compact />
            <span className="hidden shrink-0 font-display text-base font-extrabold tracking-tight text-[#FFF9EE] sm:inline">
              PASA
            </span>
            <span className="hidden text-[#4E4136] md:inline" aria-hidden="true">
              /
            </span>
            <span className="hidden truncate text-xs font-bold text-[#D7C9B5] md:inline">
              {gameState.ruleEngine === 'classic_dice'
                ? 'Classic Pashaka'
                : 'Sabha Arena · Diceless'}
              <span className="hidden text-[#B3A693] lg:inline">
                {' '}
                · {gameState.queueType === '2v2_alliance' ? '2v2 Alliance' : '4P Rapid'}
              </span>
            </span>
            <span className="hidden text-[#4E4136] lg:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden whitespace-nowrap font-mono text-xs tabular-nums text-[#B3A693] lg:inline">
              Stagnation {gameState.pliesSinceCaptureOrPawn}/40
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {roomCode && (
              <button
                type="button"
                onClick={handleCopyRoomCode}
                aria-label="Copy room code"
                className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[#3E332A] bg-[#251E19] px-2.5 py-1 font-mono text-xs font-bold text-[#FFD35A] transition hover:border-[#F7C744] sm:min-h-[40px] sm:px-3"
              >
                <span>{roomCode}</span>
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-[#2EB374]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#B3A693]" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={toggleAutoRotateBoard}
              aria-label={
                autoRotateBoard
                  ? 'Board orientation: Corner Bottom (click for Fixed North)'
                  : 'Board orientation: Fixed North (click for Corner Bottom)'
              }
              title={
                autoRotateBoard
                  ? 'Oriented with your starting corner at bottom-left'
                  : 'Fixed North board orientation (Red bottom-left)'
              }
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[#3E332A] bg-[#251E19] px-2.5 py-1 text-xs font-bold text-[#FFF9EE] transition hover:border-[#D7A859] sm:min-h-[40px] sm:px-3"
            >
              <Compass className="h-3.5 w-3.5 text-[#F6B92B]" />
              <span className="hidden sm:inline">
                {autoRotateBoard ? 'My Corner Bottom' : 'Fixed North'}
              </span>
            </button>

            {!allAssigned && (
              <GameButton variant="gold" size="sm" onClick={emitFillBots}>
                Fill Bots
              </GameButton>
            )}

            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              aria-label="Open Rules of Play"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[#3E332A] bg-[#251E19] px-2.5 py-1 text-xs font-bold text-[#FFF9EE] transition hover:border-[#D7A859] sm:min-h-[40px]"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#D7A859]" />
              <span className="hidden md:inline">Rules</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-[#3E332A] bg-[#251E19] text-[#D7C9B5] transition hover:border-[#D7A859] hover:text-[#FFF9EE] sm:min-h-[40px] sm:min-w-[40px]"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={disconnectRoom}
              aria-label="Leave match"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[#4B2624] bg-[#2D1817] px-2.5 py-1 text-xs font-bold text-[#FFB8B5] transition hover:border-[#D94842] hover:bg-[#3E1F1D] sm:min-h-[40px] sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Leave</span>
            </button>
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto flex max-w-[1400px] flex-col gap-3 px-3 py-3 sm:px-6 sm:py-4">
        {connectionStatus !== 'connected' && (
          <div className="rounded-xl border-2 border-[#E38B1D] bg-[#3E270C] px-4 py-2 text-xs font-bold text-[#FFD37A]">
            Connection interrupted — automatically reconnecting within the 45-second grace window…
          </div>
        )}

        {errorMessage && (
          <div className="flex items-center justify-between rounded-xl border-2 border-[#D94842] bg-[#451715] px-4 py-2 text-xs font-bold text-[#FFD2D0]">
            <span>{errorMessage}</span>
            <button type="button" onClick={clearError} className="ml-4 min-h-[36px] px-2 underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Waiting Table Deck (Visible when private room has unfilled seats) */}
        {!allAssigned && (
          <GameSlab
            surface="dark"
            data-testid="waiting-table-deck"
            className="flex flex-col gap-3.5 border-[#D7A859]/60 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#F7C744]">
                  Ashtapada Waiting Table
                </p>
                <h2 className="font-display text-lg font-extrabold text-[#FFF9EE]">
                  Share Room Code {roomCode} or Fill Open Corners with Bots
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {roomCode && (
                  <GameButton variant="slate" size="sm" onClick={handleCopyRoomCode}>
                    {copiedCode ? <Check className="h-3.5 w-3.5 text-[#2EB374]" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedCode ? 'Copied Code' : `Copy ${roomCode}`}</span>
                  </GameButton>
                )}
                <GameButton variant="gold" size="md" onClick={emitFillBots}>
                  <Bot className="h-4 w-4" />
                  <span>Fill Remaining Seats with Bots</span>
                </GameButton>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {TURN_ORDER.map((seat) => {
                const p = participants[seat]
                const occupied = Boolean(p.playerId)
                return (
                  <div
                    key={seat}
                    className={`flex items-center gap-2.5 rounded-xl border-2 px-3 py-2 text-xs ${
                      occupied
                        ? 'border-[#483D34] bg-[#1E1915]'
                        : 'border-dashed border-[#5A4B3D] bg-[#151210]'
                    }`}
                  >
                    <CommanderCrest seat={seat} size="sm" eliminated={!occupied} />
                    <div className="min-w-0">
                      <div className="truncate font-bold text-[#FFF9EE]">
                        {occupied ? p.username : 'Open Seat'}
                      </div>
                      <div className="text-[11px] text-[#9E9180]">
                        {occupied ? (p.isBot ? 'Bot Commander' : mySeat === seat ? 'You' : 'Human Seated') : `${PLAYER_LABELS[seat]} Corner`}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </GameSlab>
        )}

        {/* Primary Arena Grid: Board Hero + 4 Corner Plaques (Left 7 cols) | Command Deck (Right 5 cols) */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div className="flex flex-col items-center gap-2.5 lg:col-span-7">
            {/* 2v2 Alliance Tug-of-War Score Bar */}
            {gameState.queueType === '2v2_alliance' && (
              <GameSlab
                surface="dark"
                data-testid="team-score-bar"
                className="flex w-full max-w-[580px] flex-col gap-1.5 px-3 py-2 sm:px-4 sm:py-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold sm:text-xs">
                  <div className="flex items-center gap-1.5 whitespace-nowrap sm:gap-2">
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full border border-[#1B1511] bg-[#E04842]" />
                      <span className="h-2.5 w-2.5 rounded-full border border-[#1B1511] bg-[#EBB528]" />
                    </span>
                    <span className="text-[#FFF9EE]">Red + Yellow</span>
                    <span className="font-mono tabular-nums text-[#FFD35A]">
                      {teamTotals.red_yellow} pts
                    </span>
                  </div>

                  <span className="hidden font-display text-[11px] uppercase tracking-wider text-[#B3A693] sm:inline">
                    Alliance Pact
                  </span>

                  <div className="flex items-center gap-1.5 whitespace-nowrap sm:gap-2">
                    <span className="font-mono tabular-nums text-[#7BC2FF]">
                      {teamTotals.blue_green} pts
                    </span>
                    <span className="text-[#FFF9EE]">Blue + Green</span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full border border-[#1B1511] bg-[#2F86EB]" />
                      <span className="h-2.5 w-2.5 rounded-full border border-[#1B1511] bg-[#2EB374]" />
                    </span>
                  </div>
                </div>

                <div className="flex h-2 w-full overflow-hidden rounded-full border border-[#1B1511] bg-[#14100D]">
                  <div
                    className="h-full bg-gradient-to-r from-[#E04842] to-[#EBB528] transition-all duration-300"
                    style={{ width: `${redYellowPct}%` }}
                  />
                  <div className="h-full flex-1 bg-gradient-to-r from-[#2F86EB] to-[#2EB374]" />
                </div>
              </GameSlab>
            )}

            {/* Top Corner Plaques */}
            <div className="grid w-full max-w-[580px] grid-cols-2 gap-2.5">
              {renderPlaque(cornerMapping.topLeft, 'left')}
              {renderPlaque(cornerMapping.topRight, 'right')}
            </div>

            {/* 4-Layer 2.5D Sculpted Ashtapada Tabletop Board */}
            <BoardView
              gameState={gameState}
              boardOverride={replayBoard}
              mySeat={mySeat}
              participants={participants}
              boardTheme={equippedLoadout.boardTheme}
              pieceSet={equippedLoadout.pieceSet}
              flourish={equippedLoadout.flourish}
              rotationSteps={rotationSteps}
              maxSize={580}
              selectedSquare={selectedSquare}
              onSelectSquare={selectSquare}
              onCommitMove={(from, to) => emitMove(from, to)}
            />

            {/* Bottom Corner Plaques */}
            <div className="grid w-full max-w-[580px] grid-cols-2 gap-2.5">
              {renderPlaque(cornerMapping.bottomLeft, 'left')}
              {renderPlaque(cornerMapping.bottomRight, 'right')}
            </div>

            {replayPly !== null && (
              <GameSlab surface="dark" className="flex items-center gap-3 px-4 py-2 text-xs">
                <span className="font-mono font-bold tabular-nums text-[#FFD35A]">
                  Replay Ply {replayPly} / {gameState.moves.length}
                </span>
                <button
                  type="button"
                  onClick={() => setReplayPly(Math.max(0, replayPly - 1))}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-[#3E332A] bg-[#1A1512] hover:border-[#F7C744]"
                  aria-label="Previous ply"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setReplayPly(Math.min(gameState.moves.length, replayPly + 1))}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-[#3E332A] bg-[#1A1512] hover:border-[#F7C744]"
                  aria-label="Next ply"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
                <GameButton variant="gold" size="sm" onClick={() => setReplayPly(null)}>
                  Exit Replay
                </GameButton>
              </GameSlab>
            )}
          </div>

          {/* Right Command Deck (Desktop) / Thumb-Zone Command Deck (Mobile & Tablet) */}
          <aside className="flex flex-col gap-3.5 lg:col-span-5">
            <GameSlab surface="dark" className="p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Swords className="h-4 w-4 text-[#F6B92B]" />
                  <span className="font-display text-sm font-extrabold uppercase tracking-wide text-[#FFF9EE]">
                    {gameState.ruleEngine === 'classic_dice'
                      ? 'Pashaka Command Tray'
                      : 'Sabha Command Deck'}
                  </span>
                </div>
                <span
                  className="flex items-center gap-1.5 font-mono text-xs font-extrabold"
                  style={{ color: PLAYER_COLORS[gameState.currentTurn] }}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: PLAYER_COLORS[gameState.currentTurn] }}
                  />
                  {PLAYER_LABELS[gameState.currentTurn]} to move
                  {mySeat === gameState.currentTurn ? ' (You)' : ''}
                </span>
              </div>

              {gameState.ruleEngine === 'classic_dice' ? (
                <>
                  <PashakaStick
                    ruleEngine={gameState.ruleEngine}
                    currentTurn={gameState.currentTurn}
                    currentRoll={gameState.currentRoll}
                    skin={equippedLoadout.stickSkin}
                    isMyTurn={isMyTurn}
                    isPlaying={gameState.phase === 'playing'}
                    activePlayerName={participants[gameState.currentTurn]?.username}
                    turnTimeRatio={activeClockRatio}
                    onRequestRoll={emitRoll}
                  />

                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#3E332A] pt-3">
                    <span className="text-xs text-[#B3A693]">
                      {passAllowed
                        ? 'Zero legal moves — forced pass unlocked'
                        : 'Pass Turn locked while legal moves exist'}
                    </span>
                    <GameButton
                      variant={passAllowed ? 'crimson' : 'slate'}
                      size="sm"
                      onClick={() => {
                        playPassTurnSound()
                        emitPass()
                      }}
                      disabled={!passAllowed}
                    >
                      Pass Turn
                    </GameButton>
                  </div>
                </>
              ) : (
                <SabhaTurnBanner
                  currentTurn={gameState.currentTurn}
                  activePlayerName={participants[gameState.currentTurn]?.username}
                  isMyTurn={isMyTurn}
                  isPlaying={gameState.phase === 'playing'}
                  turnTimeRatio={activeClockRatio}
                />
              )}
            </GameSlab>

            {latestEvent && <TacticalBannerOverlay callout={latestEvent} />}

            {/* Tabbed Chronicle & Table Comms Slab */}
            <GameSlab surface="dark" className="overflow-hidden">
              <div
                role="tablist"
                aria-label="Match activity panels"
                className="grid grid-cols-2 gap-1.5 border-b-2 border-[#3E332A] bg-[#1A1512] p-1.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedTab === 'transcript'}
                  onClick={() => setFeedTab('transcript')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition ${
                    feedTab === 'transcript'
                      ? 'bg-[#3A3028] text-[#FFD35A] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-[#B3A693] hover:text-[#FFF9EE]'
                  }`}
                >
                  <ScrollText className="h-3.5 w-3.5" />
                  <span>Chronicle ({gameState.moves.length})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedTab === 'comms'}
                  onClick={() => setFeedTab('comms')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition ${
                    feedTab === 'comms'
                      ? 'bg-[#3A3028] text-[#FFD35A] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-[#B3A693] hover:text-[#FFF9EE]'
                  }`}
                >
                  <span>Table Comms</span>
                </button>
              </div>

              <div className="p-4">
                {feedTab === 'transcript' ? (
                  <div className="max-h-52 overflow-y-auto font-mono text-xs text-[#E4DAC9]">
                    {gameState.moves.length === 0 ? (
                      <p className="py-3 text-center text-[#9E9180]">
                        Awaiting opening move on the Ashtapada…
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                        {gameState.moves.map((m) => (
                          <div
                            key={m.ply}
                            className="flex items-center gap-1.5 truncate rounded-lg bg-[#191512] px-2 py-1"
                          >
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: PLAYER_COLORS[m.seat] }}
                            />
                            <span className="text-[#9E9180]">{m.ply}.</span>
                            <span className="truncate">{m.notation}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : chatEnabled ? (
                  <div className="space-y-2.5">
                    <div className="max-h-36 space-y-1.5 overflow-y-auto text-xs text-[#E4DAC9]">
                      {chatMessages.length === 0 ? (
                        <p className="py-2 text-[#9E9180]">No table messages yet.</p>
                      ) : (
                        chatMessages.map((msg) => (
                          <div key={msg.id} className="rounded-lg bg-[#191512] px-2.5 py-1.5">
                            <strong style={{ color: PLAYER_COLORS[msg.seat] }}>
                              {msg.sender}:
                            </strong>{' '}
                            <span>{msg.text}</span>
                          </div>
                        ))
                      )}
                    </div>
                    <form onSubmit={handleSendChat} className="flex gap-2">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Send table message…"
                        maxLength={200}
                        className="min-h-[44px] flex-1 rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3 py-1.5 text-xs text-[#FFF9EE] placeholder:text-[#8E8171] focus:border-[#F7C744] focus:outline-none"
                      />
                      <GameButton type="submit" variant="gold" size="md">
                        Send
                      </GameButton>
                    </form>
                  </div>
                ) : (
                  <p className="py-2 text-xs leading-relaxed text-[#B3A693]">
                    Anti-collusion active: player identities and public chat remain locked until
                    final placement.
                  </p>
                )}
              </div>
            </GameSlab>
          </aside>
        </div>

        {/* Victory & Defeat Podium Stage + Authoritative Transcript Verification */}
        {gameState.phase === 'finished' && replayPly === null && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Match Results"
            className="fixed inset-0 z-40 flex items-center justify-center bg-[#0B0907]/85 p-4"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-25"
              style={{ backgroundImage: `url(${victoryFanfareUrl})` }}
            />

            <GameSlab surface="dark" className="relative z-10 max-h-[92vh] w-full max-w-xl overflow-y-auto p-6">
              <div className="flex items-center gap-3.5">
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-[#1B1511] ${
                    isMyVictory
                      ? 'bg-gradient-to-b from-[#FFD35A] to-[#DF9112] text-[#211506] shadow-[0_3px_0_#8B5205]'
                      : 'bg-gradient-to-b from-[#4B4138] to-[#2A231E] text-[#FFD35A] shadow-[0_3px_0_#14100D]'
                  }`}
                >
                  <Crown className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#F7C744]">
                    {podiumEyebrow}
                  </p>
                  <h2 className="font-display text-2xl font-extrabold text-[#FFF9EE]">
                    {podiumHeadline}
                  </h2>
                </div>
              </div>

              <p className="mt-2 text-xs text-[#C2B5A2]">
                Ended via {gameState.terminationReason?.replace(/_/g, ' ') ?? 'completion'} ·{' '}
                <span className="font-mono tabular-nums">{gameState.moves.length}</span> total plies
              </p>

              {/* Authoritative Podium Standings */}
              <div className="mt-4 space-y-2">
                {scoreBreakdowns.map((row) => {
                  const badges = deriveSeatAchievements(gameState, row.seat)
                  return (
                    <div
                      key={row.seat}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 px-3.5 py-2.5 text-xs ${
                        row.placement === 1
                          ? 'border-[#F7C744] bg-[#2D2415]'
                          : 'border-[#3E332A] bg-[#1A1512]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="w-6 shrink-0 font-mono text-sm font-extrabold tabular-nums text-[#F7C744]">
                          #{row.placement ?? '-'}
                        </span>
                        <CommanderCrest seat={row.seat} size="sm" />
                        <MiniaturePreview
                          type="raja"
                          controllerColor={row.seat}
                          originColor={row.seat}
                          pieceSet={equippedLoadout.pieceSet}
                          size={30}
                          bucketPx={64}
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-bold text-[#FFF9EE]">
                              {participants[row.seat].username}
                            </span>
                            {mySeat === row.seat && (
                              <span className="text-[10px] font-extrabold uppercase text-[#FFD35A]">
                                (You)
                              </span>
                            )}
                          </div>
                          {badges.length > 0 && (
                            <div className="mt-0.5 flex flex-wrap gap-1.5 text-[10px] font-bold text-[#2EB374]">
                              {badges.map((b) => (
                                <span key={b.id}>{b.label}</span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <span className="text-[#B3A693]">
                          {row.capturePoints} cap + {row.bonusPoints} bonus
                        </span>
                        <span className="text-sm font-extrabold text-[#FFD35A]">
                          {row.totalPoints} pts
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Match Transcript Hash (Verification Reference — Amendment 6) */}
              {gameState.transcriptHash && (
                <div className="mt-4 rounded-xl border-2 border-[#3E332A] bg-[#16120F] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#D7C9B5]">
                      Match Transcript Hash (Verification Reference)
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleRunTranscriptVerification}
                        className="min-h-[36px] font-extrabold text-[#2EB374] hover:underline"
                      >
                        Verify Transcript
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyTranscriptHash}
                        className="min-h-[36px] font-bold text-[#FFD35A] hover:underline"
                      >
                        {copiedHash ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 break-all font-mono text-[11px] text-[#E4DAC9]">
                    {gameState.transcriptHash}
                  </p>
                  {manualProof?.executed && (
                    <div
                      className={`mt-2 flex items-center gap-1.5 text-xs font-bold ${
                        manualProof.verified ? 'text-[#2EB374]' : 'text-[#D94842]'
                      }`}
                    >
                      {manualProof.verified ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Transcript Hash Verified (client keccak256 matches server reference)
                          </span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          <span>Transcript Hash Mismatch</span>
                        </>
                      )}
                    </div>
                  )}
                  {!manualProof?.executed && (
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#9E9180]">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Click Verify Transcript to compute and check keccak256 locally.</span>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
                <GameButton
                  variant="slate"
                  size="md"
                  onClick={() => setReplayPly(gameState.moves.length)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Inspect Replay</span>
                </GameButton>
                <GameButton
                  variant="gold"
                  size="md"
                  data-start="true"
                  onClick={disconnectRoom}
                >
                  Back to Lobby
                </GameButton>
              </div>
            </GameSlab>
          </div>
        )}
      </div>

      <RulesDrawer open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </main>
  )
}
