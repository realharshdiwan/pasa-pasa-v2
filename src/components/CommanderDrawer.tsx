import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Compass,
  GraduationCap,
  History,
  RefreshCw,
  Settings,
  Shield,
  Trash2,
  User,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react'
import { useAccount, useConnect, useDisconnect } from 'wagmi'
import type { GameState } from '@pasa/engine'
import { saveLocalIdentity } from '../lib/supabase'
import { useMatchStore } from '../store/matchStore'
import {
  PLAYER_LABELS,
  type SeasonalCrestId,
  type SoundPackId,
} from '../utils/cosmetics'
import { verifyMatchTranscript } from '../utils/matchVerification'
import {
  isAudioMuted,
  playSinhasanaSound,
  playVrihannaukaSound,
  setActiveSoundPack,
  setAudioMuted,
} from '../utils/sound'
import MiniaturePreview from './MiniaturePreview'
import SlideOverDrawer from './SlideOverDrawer'
import CommanderCrest from './game-ui/CommanderCrest'
import GameButton from './game-ui/GameButton'
import GameSlab from './game-ui/GameSlab'

export type CommanderTab = 'profile' | 'history' | 'settings'

interface CommanderDrawerProps {
  open: boolean
  initialTab?: CommanderTab
  onClose: () => void
}

const CREST_OPTIONS: Array<{ id: SeasonalCrestId; label: string; seatPreview: 'red' | 'blue' | 'yellow' | 'green' }> = [
  { id: 'none', label: 'Standard Crest', seatPreview: 'red' },
  { id: 'senapati', label: 'Senapati Frame', seatPreview: 'green' },
  { id: 'maharaja', label: 'Maharaja Frame', seatPreview: 'yellow' },
  { id: 'chakravartin', label: 'Chakravartin Frame', seatPreview: 'blue' },
]

export default function CommanderDrawer({
  open,
  initialTab = 'profile',
  onClose,
}: CommanderDrawerProps) {
  const myPlayerId = useMatchStore((s) => s.myPlayerId)
  const myUsername = useMatchStore((s) => s.myUsername)
  const equippedLoadout = useMatchStore((s) => s.equippedLoadout)
  const autoRotateBoard = useMatchStore((s) => s.autoRotateBoard)
  const localMatchHistory = useMatchStore((s) => s.localMatchHistory)

  const setIdentity = useMatchStore((s) => s.setIdentity)
  const setLoadout = useMatchStore((s) => s.setLoadout)
  const toggleAutoRotateBoard = useMatchStore((s) => s.toggleAutoRotateBoard)
  const openAcademy = useMatchStore((s) => s.openAcademy)
  const clearLocalSessionHistory = useMatchStore((s) => s.clearLocalSessionHistory)

  const [tab, setTab] = useState<CommanderTab>(initialTab)
  const [callsignDraft, setCallsignDraft] = useState(myUsername)
  const [savedNotice, setSavedNotice] = useState(false)
  const [muted, setMuted] = useState(() => isAudioMuted())
  const [snapshotStatus, setSnapshotStatus] = useState<Record<string, string>>({})

  const { address, isConnected } = useAccount()
  const { connectors, connectAsync } = useConnect()
  const { disconnect } = useDisconnect()

  useEffect(() => {
    if (open) {
      setTab(initialTab)
      setCallsignDraft(myUsername)
      setMuted(isAudioMuted())
    }
  }, [initialTab, myUsername, open])

  const handleSaveCallsign = (e: React.FormEvent) => {
    e.preventDefault()
    const cleaned = callsignDraft.trim().slice(0, 20) || myUsername
    setIdentity(myPlayerId, cleaned)
    saveLocalIdentity({ playerId: myPlayerId, username: cleaned, elo: 1200 })
    setSavedNotice(true)
    window.setTimeout(() => setSavedNotice(false), 1800)
  }

  const handleVerifyServerSnapshot = async (matchId: string) => {
    setSnapshotStatus((prev) => ({ ...prev, [matchId]: 'Checking server snapshot…' }))
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}`)
      if (!res.ok) {
        setSnapshotStatus((prev) => ({
          ...prev,
          [matchId]: 'Server snapshot expired or match completed on another server instance.',
        }))
        return
      }
      const data = (await res.json()) as { state?: GameState }
      if (!data.state) {
        setSnapshotStatus((prev) => ({ ...prev, [matchId]: 'Snapshot payload incomplete.' }))
        return
      }
      const proof = verifyMatchTranscript(data.state)
      setSnapshotStatus((prev) => ({
        ...prev,
        [matchId]: proof.verified
          ? `Server Snapshot Verified · ${data.state!.moves.length} plies · keccak256 matched`
          : 'Server snapshot retrieved (transcript hash mismatch or missing).',
      }))
    } catch {
      setSnapshotStatus((prev) => ({
        ...prev,
        [matchId]: 'Could not reach /api/matches snapshot endpoint.',
      }))
    }
  }

  const totalLocalWins = localMatchHistory.filter((m) => m.myPlacement === 1).length

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="Commander Quarters"
      subtitle="Callsign, crest frame, local match verification & table settings"
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div
          role="tablist"
          aria-label="Commander quarters sections"
          className="grid grid-cols-3 gap-1.5 rounded-2xl border-2 border-[#3E332A] bg-[#16120F] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'profile'}
            onClick={() => setTab('profile')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition ${
              tab === 'profile'
                ? 'bg-[#3C3128] text-[#FFD35A]'
                : 'text-[#B3A693] hover:text-[#FFF9EE]'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            <span>Profile</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            onClick={() => setTab('history')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition ${
              tab === 'history'
                ? 'bg-[#3C3128] text-[#FFD35A]'
                : 'text-[#B3A693] hover:text-[#FFF9EE]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>History ({localMatchHistory.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'settings'}
            onClick={() => setTab('settings')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition ${
              tab === 'settings'
                ? 'bg-[#3C3128] text-[#FFD35A]'
                : 'text-[#B3A693] hover:text-[#FFF9EE]'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Settings</span>
          </button>
        </div>

        {tab === 'profile' && (
          <div className="space-y-4">
            <GameSlab surface="dark" className="p-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-3">
                  <CommanderCrest seat="red" size="lg" />
                  <MiniaturePreview
                    type="raja"
                    controllerColor="red"
                    pieceSet={equippedLoadout.pieceSet}
                    size={52}
                    bucketPx={96}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#F6B92B]">
                    Session Commander
                  </p>
                  <h3 className="truncate font-display text-xl font-extrabold text-[#FFF9EE]">
                    {myUsername}
                  </h3>
                  <p className="font-mono text-[11px] text-[#9E9180]">
                    Session ID {myPlayerId ? `${myPlayerId.slice(0, 8)}…` : 'initializing'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-right font-mono tabular-nums">
                  <div className="rounded-xl border border-[#3E332A] bg-[#16120F] px-3 py-2">
                    <div className="text-[10px] text-[#9E9180]">Matches</div>
                    <div className="text-base font-extrabold text-[#FFF9EE]">
                      {localMatchHistory.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#3E332A] bg-[#16120F] px-3 py-2">
                    <div className="text-[10px] text-[#9E9180]">1st Place</div>
                    <div className="text-base font-extrabold text-[#FFD35A]">{totalLocalWins}</div>
                  </div>
                </div>
              </div>
            </GameSlab>

            <GameSlab surface="dark" className="p-4">
              <form onSubmit={handleSaveCallsign} className="space-y-3">
                <label className="block text-xs font-bold text-[#D7C9B5]">
                  Commander Callsign
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={callsignDraft}
                    onChange={(e) => setCallsignDraft(e.target.value)}
                    maxLength={20}
                    className="min-h-[44px] flex-1 rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3.5 text-sm font-bold text-[#FFF9EE] focus:border-[#F7C744] focus:outline-none"
                  />
                  <GameButton type="submit" variant="gold" size="md">
                    {savedNotice ? 'Saved' : 'Update Callsign'}
                  </GameButton>
                </div>
              </form>
            </GameSlab>

            <GameSlab surface="dark" className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-extrabold text-[#FFF9EE]">
                  Commander Crest Frame
                </h3>
                <span className="text-xs text-[#9E9180]">Cosmetic Display</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {CREST_OPTIONS.map((opt) => {
                  const active = equippedLoadout.avatarFrame === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLoadout({ avatarFrame: opt.id })}
                      className={`flex min-h-[52px] items-center gap-3 rounded-xl border-2 px-3 py-2 text-left text-xs font-extrabold transition ${
                        active
                          ? 'border-[#F7C744] bg-[#362B19] text-[#FFD35A]'
                          : 'border-[#3E332A] bg-[#16120F] text-[#D7C9B5] hover:border-[#8C7A63]'
                      }`}
                    >
                      <CommanderCrest seat={opt.seatPreview} size="sm" />
                      <span>{opt.label}</span>
                    </button>
                  )
                })}
              </div>
            </GameSlab>
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#453A31] bg-[#1D1815] p-3.5 text-xs leading-relaxed text-[#C2B5A2]">
              <strong className="text-[#FFD35A]">Session Storage Note:</strong> Matches completed in
              this browser are indexed locally and verified against{' '}
              <span className="font-mono text-[#FFF9EE]">GET /api/matches/:id</span>. Persistent
              cross-device account sign-in and a player-wide{' '}
              <span className="font-mono text-[#FFF9EE]">GET /api/matches?playerId=…</span> query
              endpoint remain a pending backend dependency.
            </div>

            {localMatchHistory.length === 0 ? (
              <GameSlab surface="dark" className="p-8 text-center text-xs text-[#9E9180]">
                No completed matches recorded in this browser yet. Finish a match to inspect its
                verified placement and transcript hash here.
              </GameSlab>
            ) : (
              <div className="space-y-2.5">
                {localMatchHistory.map((item) => {
                  const statusMsg = snapshotStatus[item.matchId]
                  return (
                    <GameSlab key={item.matchId} surface="dark" className="space-y-2 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-extrabold text-[#FFD35A]">
                            {item.myPlacement ? `#${item.myPlacement}` : 'Completed'}
                          </span>
                          <span className="font-bold text-[#FFF9EE]">
                            {item.ruleEngine === 'classic_dice'
                              ? 'Classic Pashaka'
                              : 'Sabha Diceless'}{' '}
                            · {item.queueType === '2v2_alliance' ? '2v2 Alliance' : '4P Rapid'}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[#B3A693]">
                          {item.totalPlies} plies ·{' '}
                          {item.myPoints !== null ? `${item.myPoints} pts` : PLAYER_LABELS[item.winnerSeat ?? 'red']}
                        </span>
                      </div>

                      {item.transcriptHash && (
                        <p className="truncate font-mono text-[11px] text-[#9E9180]">
                          Ref: {item.transcriptHash}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3E332A] pt-2">
                        <span className="text-[11px] text-[#9E9180]">
                          {new Date(item.finishedAtMs).toLocaleString()}
                        </span>
                        <GameButton
                          variant="slate"
                          size="sm"
                          onClick={() => void handleVerifyServerSnapshot(item.matchId)}
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Verify Snapshot</span>
                        </GameButton>
                      </div>

                      {statusMsg && (
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#2EB374]">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{statusMsg}</span>
                        </div>
                      )}
                    </GameSlab>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'settings' && (
          <div className="space-y-4">
            <GameSlab surface="dark" className="space-y-4 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-extrabold text-[#FFF9EE]">
                    Table Audio
                  </h3>
                  <p className="text-xs text-[#9E9180]">
                    Synthesized ivory stick clacks, captures, and temple chimes
                  </p>
                </div>
                <GameButton
                  variant={muted ? 'crimson' : 'emerald'}
                  size="md"
                  onClick={() => {
                    const next = !muted
                    setAudioMuted(next)
                    setMuted(next)
                  }}
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  <span>{muted ? 'Muted' : 'Sound On'}</span>
                </GameButton>
              </div>

              <div className="space-y-2 border-t border-[#3E332A] pt-3">
                <div className="flex items-center justify-between text-xs font-bold text-[#D7C9B5]">
                  <span>Acoustic Pack</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (equippedLoadout.soundPack === 'vrihannauka_wave') {
                        playVrihannaukaSound()
                      } else {
                        playSinhasanaSound()
                      }
                    }}
                    className="min-h-[36px] text-[#FFD35A] hover:underline"
                  >
                    Preview Chime
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'classic', label: 'Classic Ivory & Wood' },
                      { id: 'vrihannauka_wave', label: 'Ganga Shankha Chimes' },
                    ] as Array<{ id: SoundPackId; label: string }>
                  ).map((pack) => (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => {
                        setActiveSoundPack(pack.id)
                        setLoadout({ soundPack: pack.id })
                      }}
                      className={`min-h-[44px] rounded-xl border-2 px-3 text-xs font-extrabold transition ${
                        equippedLoadout.soundPack === pack.id
                          ? 'border-[#F7C744] bg-[#362B19] text-[#FFD35A]'
                          : 'border-[#3E332A] bg-[#16120F] text-[#B3A693] hover:text-[#FFF9EE]'
                      }`}
                    >
                      {pack.label}
                    </button>
                  ))}
                </div>
              </div>
            </GameSlab>

            <GameSlab surface="dark" className="flex items-center justify-between gap-3 p-4">
              <div>
                <h3 className="font-display text-sm font-extrabold text-[#FFF9EE]">
                  Default Board Orientation
                </h3>
                <p className="text-xs text-[#9E9180]">
                  Rotate Ashtapada so your starting corner sits bottom-left
                </p>
              </div>
              <GameButton variant="slate" size="md" onClick={toggleAutoRotateBoard}>
                <Compass className="h-4 w-4 text-[#F6B92B]" />
                <span>{autoRotateBoard ? 'My Corner Bottom' : 'Fixed North'}</span>
              </GameButton>
            </GameSlab>

            <GameSlab surface="dark" className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <h3 className="font-display text-sm font-extrabold text-[#FFF9EE]">
                  Base Smart Wallet
                </h3>
                <p className="text-xs text-[#9E9180]">
                  {isConnected && address
                    ? `Connected: ${address.slice(0, 6)}…${address.slice(-4)}`
                    : 'Used optionally for sponsored USDC prize self-claim or Base Atelier'}
                </p>
              </div>
              {isConnected ? (
                <GameButton variant="slate" size="md" onClick={() => disconnect()}>
                  Disconnect Wallet
                </GameButton>
              ) : (
                <GameButton
                  variant="gold"
                  size="md"
                  onClick={async () => {
                    const connector = connectors[0]
                    if (connector) {
                      try {
                        await connectAsync({ connector })
                      } catch {
                        // User cancelled
                      }
                    }
                  }}
                >
                  <Wallet className="h-4 w-4" />
                  <span>Connect Wallet</span>
                </GameButton>
              )}
            </GameSlab>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <GameButton
                variant="slate"
                size="md"
                onClick={() => {
                  onClose()
                  openAcademy()
                }}
              >
                <GraduationCap className="h-4 w-4 text-[#D7A859]" />
                <span>Re-open Chaturaji Academy</span>
              </GameButton>

              <GameButton
                variant="crimson"
                size="md"
                onClick={clearLocalSessionHistory}
                disabled={localMatchHistory.length === 0}
              >
                <Trash2 className="h-4 w-4" />
                <span>Clear Local History</span>
              </GameButton>
            </div>
          </div>
        )}
      </div>
    </SlideOverDrawer>
  )
}
