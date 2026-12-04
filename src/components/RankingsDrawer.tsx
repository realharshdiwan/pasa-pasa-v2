import { useEffect, useState } from 'react'
import { Crown, RefreshCw, Shield, Trophy } from 'lucide-react'
import type { LadderId } from '@pasa/engine'
import { useMatchStore } from '../store/matchStore'
import { getRankBadgeMeta } from '../utils/boardEffects'
import SlideOverDrawer from './SlideOverDrawer'
import CommanderCrest from './game-ui/CommanderCrest'
import GameButton from './game-ui/GameButton'
import GameSlab from './game-ui/GameSlab'

interface LeaderboardRow {
  userId: string
  username: string
  elo: number
  wins: number
  gamesPlayed: number
}

const LADDER_TABS: Array<{ id: LadderId; label: string }> = [
  { id: 'sabha_2v2', label: 'Sabha 2v2' },
  { id: 'sabha_ffa', label: 'Sabha 4P' },
  { id: 'classic_dice_2v2', label: 'Pashaka 2v2' },
  { id: 'classic_dice_ffa', label: 'Pashaka 4P' },
]

interface RankingsDrawerProps {
  open: boolean
  onClose: () => void
}

export default function RankingsDrawer({ open, onClose }: RankingsDrawerProps) {
  const myPlayerId = useMatchStore((s) => s.myPlayerId)
  const myUsername = useMatchStore((s) => s.myUsername)

  const [activeLadder, setActiveLadder] = useState<LadderId>('sabha_2v2')
  const [entries, setEntries] = useState<LeaderboardRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadLadder = (ladder: LadderId) => {
    setLoading(true)
    setError(null)
    fetch(`/api/leaderboard?ladder=${ladder}`)
      .then((r) => {
        if (!r.ok) throw new Error('Could not load ladder standings.')
        return r.json()
      })
      .then((data: { entries?: LeaderboardRow[] }) => {
        setEntries(data.entries ?? [])
        setLoading(false)
      })
      .catch(() => {
        setError('Unable to reach leaderboard service.')
        setLoading(false)
      })
  }

  useEffect(() => {
    if (!open) return
    loadLadder(activeLadder)
  }, [activeLadder, open])

  const topThree = entries.slice(0, 3)

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="Hall of Senapatis"
      subtitle="Free-entry skill ladders across Sabha Diceless & Classic Pashaka"
      maxWidthClass="max-w-3xl"
      headerActions={
        <GameButton variant="slate" size="sm" onClick={() => loadLadder(activeLadder)}>
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </GameButton>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-[#3E332A] bg-[#16120F] p-1 sm:grid-cols-4">
          {LADDER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveLadder(tab.id)}
              className={`min-h-[44px] rounded-xl px-3 text-xs font-extrabold transition ${
                activeLadder === tab.id
                  ? 'bg-[#3C3128] text-[#FFD35A]'
                  : 'text-[#B3A693] hover:text-[#FFF9EE]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Top 3 Podium Showcase */}
        {!loading && !error && topThree.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {topThree.map((row, idx) => {
              const rankMeta = getRankBadgeMeta(row.elo)
              const seat = idx === 0 ? 'yellow' : idx === 1 ? 'red' : 'green'
              return (
                <GameSlab
                  key={row.userId || row.username}
                  surface="dark"
                  className={`flex flex-col gap-2 p-4 ${
                    idx === 0 ? 'border-[#F7C744]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-extrabold tabular-nums text-[#FFD35A]">
                      #{idx + 1}
                    </span>
                    <span className="text-[11px] font-bold text-[#C2B5A2]">{rankMeta.title}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <CommanderCrest seat={seat} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-extrabold text-[#FFF9EE]">
                        {row.username}
                      </div>
                      <div className="font-mono text-xs tabular-nums text-[#9E9180]">
                        {row.wins}W / {row.gamesPlayed}G
                      </div>
                    </div>
                  </div>
                  <div className="mt-1 flex items-center justify-between border-t border-[#3E332A] pt-2 font-mono text-xs tabular-nums">
                    <span className="text-[#9E9180]">Elo Rating</span>
                    <span className="text-base font-extrabold text-[#FFD35A]">{row.elo}</span>
                  </div>
                </GameSlab>
              )
            })}
          </div>
        )}

        <GameSlab surface="dark" className="overflow-hidden">
          {loading ? (
            <p className="py-10 text-center text-xs text-[#9E9180]">
              Loading Sabha standings…
            </p>
          ) : error ? (
            <p className="py-10 text-center text-xs font-bold text-[#FFB8B5]">{error}</p>
          ) : entries.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#9E9180]">
              No ranked matches recorded on this ladder yet.
            </p>
          ) : (
            <div className="divide-y divide-[#2E251D]">
              {entries.map((row, idx) => {
                const isSelf =
                  (myPlayerId && row.userId === myPlayerId) ||
                  (myUsername && row.username === myUsername)
                const rankMeta = getRankBadgeMeta(row.elo)
                return (
                  <div
                    key={row.userId || `${row.username}-${idx}`}
                    className={`flex items-center justify-between gap-3 px-4 py-3 text-sm ${
                      isSelf ? 'bg-[#322715]' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-extrabold tabular-nums ${
                          idx === 0
                            ? 'bg-[#F7C744] text-[#211506]'
                            : idx === 1
                              ? 'bg-[#D6D0C4] text-[#1E1915]'
                              : idx === 2
                                ? 'bg-[#C97C42] text-[#FFF9EE]'
                                : 'bg-[#2A231E] text-[#9E9180]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-bold text-[#FFF9EE]">{row.username}</span>
                          {isSelf && (
                            <span className="text-[10px] font-extrabold uppercase text-[#FFD35A]">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#9E9180]">{rankMeta.title}</div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4 font-mono text-xs tabular-nums">
                      <span className="text-[#B3A693]">
                        {row.wins}W / {row.gamesPlayed}G
                      </span>
                      <span className="flex items-center gap-1 text-sm font-extrabold text-[#FFD35A]">
                        {idx === 0 && <Crown className="h-3.5 w-3.5" />}
                        {row.elo}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </GameSlab>

        <div className="flex items-center gap-2 rounded-xl border border-[#3E332A] bg-[#16120F] px-3.5 py-2.5 text-xs text-[#B3A693]">
          <Shield className="h-4 w-4 shrink-0 text-[#2EB374]" />
          <span>
            Anti-collusion active in 4P Rapid Skirmish: names mask as Seat 1–4 and public chat
            locks until final placement.
          </span>
        </div>
      </div>
    </SlideOverDrawer>
  )
}
