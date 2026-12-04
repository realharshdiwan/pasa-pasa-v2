import type { PlayerColor } from '@pasa/engine'
import { PLAYER_COLORS, PLAYER_LABELS } from '../utils/cosmetics'
import { SCULPTED_TRADITIONAL_SET } from '../utils/pieceArt'

interface SabhaTurnBannerProps {
  currentTurn: PlayerColor
  activePlayerName?: string
  isMyTurn: boolean
  isPlaying: boolean
  turnTimeRatio: number
}

const DIVISIONS = [
  { type: 'nauka' as const, label: 'Nauka' },
  { type: 'ashva' as const, label: 'Ashva' },
  { type: 'gaja' as const, label: 'Gaja' },
  { type: 'padati' as const, label: 'Padati' },
  { type: 'raja' as const, label: 'Raja' },
]

export default function SabhaTurnBanner({
  currentTurn,
  activePlayerName,
  isMyTurn,
  isPlaying,
  turnTimeRatio,
}: SabhaTurnBannerProps) {
  const clampedRatio = Math.max(0, Math.min(1, turnTimeRatio))
  const seatColor = PLAYER_COLORS[currentTurn]
  const displayName = activePlayerName || PLAYER_LABELS[currentTurn]

  return (
    <div
      data-testid="sabha-turn-banner"
      className="flex flex-col gap-3 rounded-2xl border-2 border-[#3E332A] bg-gradient-to-b from-[#231D18] to-[#191410] p-4 shadow-[inset_0_1px_0_rgba(255,244,224,0.06)]"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-bold uppercase tracking-wider text-[#D7A859]">
          Sabha Arena · Diceless
        </span>
        <span className="font-bold text-[#2EB374]">All Divisions Unlocked</span>
      </div>

      <div className="flex items-center gap-3">
        <span
          className="h-9 w-2 shrink-0 rounded-full border border-[#1B1511]"
          style={{ backgroundColor: seatColor }}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="font-display text-sm font-extrabold text-[#FFF9EE] sm:text-base">
            {!isPlaying
              ? 'Match Concluded'
              : isMyTurn
                ? 'Your Turn — Command Any Legal Piece'
                : `${displayName} to Move`}
          </div>
          <p className="mt-0.5 text-xs text-[#C2B5A2]">
            Pure calculation without dice · Sinhasana (+3) active on fallen thrones
          </p>
        </div>
      </div>

      {/* Mini Division Crest Strip showing pure unrestricted movement */}
      <div className="grid grid-cols-5 gap-1.5">
        {DIVISIONS.map((d) => (
          <div
            key={d.type}
            className="flex flex-col items-center gap-0.5 rounded-xl border border-[#3C3128] bg-[#16120F] py-1.5 text-center"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
              <path
                d={SCULPTED_TRADITIONAL_SET[d.type].bodyPath}
                fill={isMyTurn && isPlaying ? seatColor : '#8E7F6D'}
              />
            </svg>
            <span className="text-[10px] font-bold text-[#D7C9B5]">{d.label}</span>
          </div>
        ))}
      </div>

      {/* Turn Clock Ratio Bar */}
      <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#1B1511] bg-[#120E0B]">
        <div
          className="h-full rounded-full transition-[width] duration-200"
          style={{
            width: `${Math.max(4, Math.round(clampedRatio * 100))}%`,
            backgroundColor: seatColor,
          }}
        />
      </div>
    </div>
  )
}
