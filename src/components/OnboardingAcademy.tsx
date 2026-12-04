import { useMemo, useState } from 'react'
import { ArrowRight, BookOpen, CheckCircle2, Crown, RotateCcw, SkipForward } from 'lucide-react'
import {
  applyMove,
  createEmptyBoard,
  createInitialGameState,
  parseSquareName,
  type GameState,
  type Position,
} from '@pasa/engine'
import academyMuralUrl from '../assets/images/academy_chaturaji_mural_1796399863661.jpg'
import { useMatchStore } from '../store/matchStore'
import BoardView from './Board'
import MiniaturePreview from './MiniaturePreview'
import PashakaStick from './PashakaStick'
import GameBrandMark from './game-ui/GameBrandMark'
import GameButton from './game-ui/GameButton'
import GameSlab from './game-ui/GameSlab'

type DrillIndex = 0 | 1 | 2

interface DrillSpec {
  id: DrillIndex
  title: string
  subtitle: string
  instruction: string
  expectedHint: string
  successDetail: string
  needsRoll: boolean
}

const DRILLS: DrillSpec[] = [
  {
    id: 0,
    title: 'Drill 1 · Pashaka Parity & Boat Leap',
    subtitle: 'Oblong die roll 2 unlocks Nauka',
    instruction:
      'Cast the oblong Pashaka stick below to land a 2 (Nauka), then leap your corner Red Boat diagonally over the pawn line from a1 to c3.',
    expectedHint: 'Step 1: Roll Pashaka · Step 2: Tap a1 Boat · Step 3: Tap c3',
    successDetail:
      'Well played. Nauka leaps two squares diagonally over any piece, and a rolled 2 also permits moving your Raja.',
    needsRoll: true,
  },
  {
    id: 1,
    title: 'Drill 2 · Fallen Throne & Sinhasana',
    subtitle: 'Claiming +3 bonus points on empty royal seats',
    instruction:
      'Blue has been eliminated, leaving Throne h4 empty. Move your Red Raja from g3 onto h4 to claim Sinhasana.',
    expectedHint: 'Tap Red Raja at g3, then tap the gold-bordered Throne at h4.',
    successDetail:
      'Sinhasana claimed (+3 pts). Every fallen Throne can be scored once per match by the first Raja to occupy it.',
    needsRoll: false,
  },
  {
    id: 2,
    title: 'Drill 3 · Vrihannauka Fleet Capture',
    subtitle: 'Completing a 2×2 square of Boats spares allies & sweeps foes',
    instruction:
      'Red’s Boat at c3 can complete a 2×2 cluster [d4, e4, d5, e5]. Leap c3 → e5 to capture Blue and Green Boats (+4 pts) while sparing your Yellow ally.',
    expectedHint: 'Tap Red Nauka at c3, then leap to e5.',
    successDetail:
      'Vrihannauka triumph! Completing a 2×2 Boat formation sweeps hostile Boats (+2 each) and triggers auto-promotion if an origin Nauka slot opens.',
    needsRoll: false,
  },
]

function buildDrillState(index: DrillIndex): GameState {
  if (index === 0) {
    return createInitialGameState({
      matchId: 'academy-drill-1',
      ruleEngine: 'classic_dice',
      queueType: '4p_rapid',
      isRanked: false,
    })
  }

  if (index === 1) {
    const base = createInitialGameState({
      matchId: 'academy-drill-2',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
      isRanked: false,
    })
    const board = createEmptyBoard()
    board[2][6] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }
    return {
      ...base,
      board,
      players: {
        ...base.players,
        blue: { ...base.players.blue, isEliminated: true },
      },
    }
  }

  const base = createInitialGameState({
    matchId: 'academy-drill-3',
    ruleEngine: 'sabha_diceless',
    queueType: '2v2_alliance',
    isRanked: false,
  })
  const board = createEmptyBoard()
  board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
  board[3][7] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
  board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
  board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }

  board[2][2] = { id: 'red-nauka', type: 'nauka', color: 'red', controlledBy: 'red' }
  board[3][3] = { id: 'yellow-nauka', type: 'nauka', color: 'yellow', controlledBy: 'yellow' }
  board[3][4] = { id: 'blue-nauka', type: 'nauka', color: 'blue', controlledBy: 'blue' }
  board[4][3] = { id: 'green-nauka', type: 'nauka', color: 'green', controlledBy: 'green' }

  return {
    ...base,
    board,
  }
}

const ARMY_SPECIMENS = [
  {
    type: 'nauka' as const,
    name: 'Nauka',
    role: 'River Boat',
    value: '+2 pts',
    die: '2',
    note: 'Leaps 2 squares diagonally over allies or foes.',
  },
  {
    type: 'ashva' as const,
    name: 'Ashva',
    role: 'War Horse',
    value: '+3 pts',
    die: '3',
    note: 'Standard Knight L-jump across ranks and files.',
  },
  {
    type: 'gaja' as const,
    name: 'Gaja',
    role: 'War Elephant',
    value: '+4 pts',
    die: '4',
    note: 'Orthogonal Rook slide along clear corridors.',
  },
  {
    type: 'padati' as const,
    name: 'Padati',
    role: 'Vanguard Infantry',
    value: '+1 pt',
    die: '5',
    note: '1 step toward the opposite edge; captures 1 diagonal forward.',
  },
  {
    type: 'raja' as const,
    name: 'Raja',
    role: 'Sovereign King',
    value: '+5 pts',
    die: 'Any',
    note: '1 step any direction; claims +3 Sinhasana on fallen Thrones.',
  },
]

export default function OnboardingAcademy() {
  const completeOnboarding = useMatchStore((s) => s.completeOnboarding)
  const equippedLoadout = useMatchStore((s) => s.equippedLoadout)

  const [stage, setStage] = useState<'history' | 'drills' | 'ready'>('history')
  const [selectedPiece, setSelectedPiece] = useState<(typeof ARMY_SPECIMENS)[number]['type']>('raja')
  const [drillIdx, setDrillIdx] = useState<DrillIndex>(0)
  const [drillState, setDrillState] = useState<GameState>(() => buildDrillState(0))
  const [selectedSq, setSelectedSq] = useState<Position | null>(null)
  const [drillSolved, setDrillSolved] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  const currentDrill = DRILLS[drillIdx]

  const selectDrill = (idx: DrillIndex) => {
    setDrillIdx(idx)
    setDrillState(buildDrillState(idx))
    setSelectedSq(null)
    setDrillSolved(false)
    setFeedback(null)
  }

  const handleDrillRoll = () => {
    if (drillIdx !== 0 || drillState.currentRoll !== null) return
    setDrillState((prev) => ({ ...prev, currentRoll: 2 }))
    setSelectedSq(parseSquareName('a1'))
    setFeedback(null)
  }

  const handleDrillMove = (from: Position, to: Position) => {
    try {
      const next = applyMove(drillState, 'red', from, to)
      setDrillState(next)
      setSelectedSq(null)

      const last = next.moves[next.moves.length - 1]
      if (drillIdx === 0 && to.row === 2 && to.col === 2) {
        setDrillSolved(true)
        setFeedback(currentDrill.successDetail)
      } else if (drillIdx === 1 && (last?.sinhasanaBonusPts ?? 0) > 0) {
        setDrillSolved(true)
        setFeedback(currentDrill.successDetail)
      } else if (drillIdx === 2 && (last?.vrihannaukaCaptures ?? 0) > 0) {
        setDrillSolved(true)
        setFeedback(currentDrill.successDetail)
      } else {
        setFeedback('Valid move, though try the highlighted drill objective—tap Reset Drill to retry.')
      }
    } catch {
      setFeedback('Select the highlighted piece and move onto the drill target square.')
    }
  }

  const boardPreviewMax = useMemo(() => 440, [])
  const inspectedUnit = ARMY_SPECIMENS.find((a) => a.type === selectedPiece) ?? ARMY_SPECIMENS[0]

  return (
    <main className="arena-backdrop relative min-h-screen px-4 py-5 text-[#FFF9EE] sm:px-6 sm:py-7">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center opacity-22"
        style={{ backgroundImage: `url(${academyMuralUrl})` }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_80%_70%_at_50%_40%,rgba(21,18,16,0.58),rgba(14,11,9,0.95))]"
      />

      <div className="relative z-10 mx-auto flex max-w-6xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#2E251D] pb-4">
          <GameBrandMark />

          <nav
            aria-label="Academy stages"
            className="flex items-center gap-1 rounded-2xl border-2 border-[#3E332A] bg-[#1D1815] p-1"
          >
            <button
              type="button"
              onClick={() => setStage('history')}
              className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                stage === 'history'
                  ? 'bg-[#3C3128] text-[#FFD35A] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                  : 'text-[#B3A693] hover:text-[#FFF9EE]'
              }`}
            >
              1. Origins
            </button>
            <button
              type="button"
              onClick={() => setStage('drills')}
              className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                stage === 'drills'
                  ? 'bg-[#3C3128] text-[#FFD35A] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                  : 'text-[#B3A693] hover:text-[#FFF9EE]'
              }`}
            >
              2. Tactical Drills
            </button>
            <button
              type="button"
              onClick={() => setStage('ready')}
              className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                stage === 'ready'
                  ? 'bg-[#3C3128] text-[#FFD35A] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                  : 'text-[#B3A693] hover:text-[#FFF9EE]'
              }`}
            >
              3. Enter Arena
            </button>
          </nav>

          <GameButton variant="slate" size="md" onClick={completeOnboarding}>
            <span>Skip to Lobby</span>
            <SkipForward className="h-3.5 w-3.5" />
          </GameButton>
        </header>

        {stage === 'history' && (
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <GameSlab surface="dark" className="relative flex flex-col justify-between gap-6 overflow-hidden p-6 sm:p-7 lg:col-span-7">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#F6B92B]">
                  <BookOpen className="h-4 w-4" />
                  <span>Tithitattva Heritage · Chaturaji Academy</span>
                </div>
                <h1 className="font-display text-3xl font-extrabold leading-tight text-[#FFF9EE] text-balance sm:text-4xl">
                  Four Armies on the Ashtapada Board
                </h1>
                <p className="text-sm leading-relaxed text-[#D7C9B5]">
                  Recorded in Raghunandana’s <em>Tithitattva</em> as{' '}
                  <strong className="text-[#FFF9EE]">Chaturaji</strong> (“four kings”), this ancient
                  four-player ancestor of modern chess places four independent armies—Boat, Horse,
                  Elephant, Foot Soldier, and King—in opposite corners of an 8×8 grid.
                </p>
                <p className="text-sm leading-relaxed text-[#D7C9B5]">
                  Instead of ending at checkmate, commanders score{' '}
                  <strong className="text-[#FFF9EE]">capture points</strong>, seize conquered armies
                  when an enemy Raja falls, and contest empty royal Thrones (
                  <em>Sinhasana</em>). Master both classic{' '}
                  <strong className="text-[#FFF9EE]">Pashaka</strong> oblong-stick dice and pure{' '}
                  <strong className="text-[#FFF9EE]">Sabha Diceless</strong> warfare.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#3E332A] pt-5">
                <span className="text-xs font-medium text-[#B3A693]">
                  3 hands-on board drills · under 60 seconds
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <GameButton variant="slate" size="md" onClick={completeOnboarding}>
                    Skip Intro
                  </GameButton>
                  <GameButton variant="gold" size="md" onClick={() => setStage('drills')}>
                    <span>Begin Tactical Drills</span>
                    <ArrowRight className="h-4 w-4" />
                  </GameButton>
                </div>
              </div>
            </GameSlab>

            {/* Interactive Five-Division 3D Showcase Deck */}
            <GameSlab surface="dark" className="flex flex-col justify-between gap-4 p-6 lg:col-span-5">
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#FFF9EE]">
                  The Five Divisions
                </h2>
                <p className="mt-0.5 text-xs text-[#B3A693]">
                  Tap any 3D miniature to inspect movement &amp; Pashaka parity (<span className="font-mono text-[#FFD35A]">2–5</span>)
                </p>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {ARMY_SPECIMENS.map((item) => {
                  const active = selectedPiece === item.type
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => setSelectedPiece(item.type)}
                      className={`flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 transition ${
                        active
                          ? 'border-[#F7C744] bg-[#362B19] shadow-[0_2px_0_#14100D]'
                          : 'border-[#3E332A] bg-[#1A1512] hover:border-[#8C7A63]'
                      }`}
                    >
                      <MiniaturePreview
                        type={item.type}
                        controllerColor="red"
                        pieceSet={equippedLoadout.pieceSet}
                        size={40}
                        bucketPx={64}
                      />
                      <span className="text-[11px] font-extrabold text-[#FFF9EE]">{item.name}</span>
                    </button>
                  )
                })}
              </div>

              <div className="rounded-2xl border-2 border-[#3E332A] bg-[#16120F] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-display text-base font-extrabold text-[#FFD35A]">
                    {inspectedUnit.name} · {inspectedUnit.role}
                  </div>
                  <div className="flex items-center gap-3 font-mono text-xs font-extrabold tabular-nums">
                    <span className="text-[#D7C9B5]">Die {inspectedUnit.die}</span>
                    <span className="text-[#2EB374]">{inspectedUnit.value}</span>
                  </div>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#D7C9B5]">
                  {inspectedUnit.note}
                </p>
              </div>
            </GameSlab>
          </section>
        )}

        {stage === 'drills' && (
          <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="flex flex-col items-center gap-3 lg:col-span-6">
              <BoardView
                gameState={drillState}
                mySeat="red"
                boardTheme={equippedLoadout.boardTheme}
                pieceSet={equippedLoadout.pieceSet}
                flourish={equippedLoadout.flourish}
                maxSize={boardPreviewMax}
                selectedSquare={selectedSq}
                onSelectSquare={setSelectedSq}
                onCommitMove={handleDrillMove}
              />
            </div>

            <GameSlab surface="dark" className="flex flex-col gap-5 p-6 lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-xl border-2 border-[#3E332A] bg-[#191410] p-1">
                  {DRILLS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => selectDrill(d.id)}
                      className={`min-h-[44px] whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                        drillIdx === d.id
                          ? 'bg-[#3C3128] text-[#FFD35A]'
                          : 'text-[#B3A693] hover:text-[#FFF9EE]'
                      }`}
                    >
                      Drill {d.id + 1}
                    </button>
                  ))}
                </div>

                <GameButton variant="slate" size="sm" onClick={() => selectDrill(drillIdx)}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Drill</span>
                </GameButton>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#F6B92B]">
                  {currentDrill.subtitle}
                </p>
                <h2 className="font-display text-2xl font-extrabold text-[#FFF9EE]">
                  {currentDrill.title}
                </h2>
                <p className="text-sm leading-relaxed text-[#D7C9B5]">{currentDrill.instruction}</p>
                <p className="rounded-xl border border-[#3E332A] bg-[#16120F] px-3.5 py-2.5 font-mono text-xs text-[#FFD35A]">
                  {currentDrill.expectedHint}
                </p>
              </div>

              {currentDrill.needsRoll && (
                <div className="border-t border-[#3E332A] pt-4">
                  <PashakaStick
                    ruleEngine="classic_dice"
                    currentTurn="red"
                    currentRoll={drillState.currentRoll}
                    skin={equippedLoadout.stickSkin}
                    isMyTurn={!drillSolved}
                    isPlaying={!drillSolved}
                    onRequestRoll={handleDrillRoll}
                  />
                </div>
              )}

              {feedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2.5 rounded-xl border-2 px-4 py-3 text-xs leading-relaxed ${
                    drillSolved
                      ? 'border-[#2EB374] bg-[#133C29] text-[#E6FFF2]'
                      : 'border-[#E38B1D] bg-[#42290D] text-[#FFF1D6]'
                  }`}
                >
                  {drillSolved && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2EB374]" />}
                  <span>{feedback}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#3E332A] pt-4">
                <span className="font-mono text-xs font-bold tabular-nums text-[#D7C9B5]">
                  Red Score: <strong className="text-[#FFD35A]">{drillState.players.red.points} pts</strong>
                </span>

                {drillIdx < 2 ? (
                  <GameButton
                    variant={drillSolved ? 'gold' : 'slate'}
                    size="md"
                    onClick={() => selectDrill((drillIdx + 1) as DrillIndex)}
                  >
                    <span>{drillSolved ? 'Next Drill' : 'Skip to Next Drill'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </GameButton>
                ) : (
                  <GameButton variant="emerald" size="md" onClick={() => setStage('ready')}>
                    <span>Complete Academy</span>
                    <ArrowRight className="h-4 w-4" />
                  </GameButton>
                )}
              </div>
            </GameSlab>
          </section>
        )}

        {stage === 'ready' && (
          <GameSlab
            surface="dark"
            className="mx-auto flex max-w-2xl flex-col items-center gap-5 p-8 text-center"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#1B1511] bg-gradient-to-b from-[#3BD484] to-[#1A8C4F] text-white shadow-[0_4px_0_#126138]">
              <Crown className="h-7 w-7" />
            </div>
            <h2 className="font-display text-3xl font-extrabold text-[#FFF9EE] text-balance">
              Ready for the Sabha Table
            </h2>
            <p className="max-w-lg text-sm leading-relaxed text-[#D7C9B5]">
              You have seen Pashaka die parity, Sinhasana throne bonuses, and Vrihannauka boat
              sweeps. Enter the Lobby Hub to launch an instant match, host a 4-player table, or
              enter free-entry cups in Sabha Arena.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <GameButton variant="slate" size="md" onClick={() => selectDrill(0)}>
                Replay Drills
              </GameButton>
              <GameButton variant="gold" size="lg" onClick={completeOnboarding}>
                <span>Enter Lobby Hub</span>
                <ArrowRight className="h-4 w-4" />
              </GameButton>
            </div>
          </GameSlab>
        )}
      </div>
    </main>
  )
}
