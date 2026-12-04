import { Crown, Skull, Trophy } from 'lucide-react'
import type { PlayerColor, QueueType, TeamId } from '@pasa/engine'
import type { ClockSemanticState } from '../../utils/gameEvents'
import { SEAT_PIGMENTS } from '../../utils/pieceArt'
import CommanderCrest from './CommanderCrest'

interface CornerPlayerPlaqueProps {
  seat: PlayerColor
  username: string
  isMe: boolean
  isActive: boolean
  isEliminated: boolean
  forfeited: boolean
  points: number
  liveRank: number
  team: TeamId
  queueType: QueueType
  graceRemainingSec: number | null
  clockState: ClockSemanticState
  clockLabel: string
  align?: 'left' | 'right'
}

export default function CornerPlayerPlaque({
  seat,
  username,
  isMe,
  isActive,
  isEliminated,
  forfeited,
  points,
  liveRank,
  team,
  queueType,
  graceRemainingSec,
  clockState,
  clockLabel,
  align = 'left',
}: CornerPlayerPlaqueProps) {
  const pigment = SEAT_PIGMENTS[seat]

  const statusText = isEliminated
    ? forfeited
      ? 'Forfeited'
      : 'Raja Fallen'
    : graceRemainingSec !== null
      ? `Reconnect ${graceRemainingSec}s`
      : isActive
        ? isMe
          ? 'Your Move'
          : 'Thinking'
        : queueType === '2v2_alliance'
          ? team === 'red_yellow'
            ? 'Sun Pact (R+Y)'
            : 'River Pact (B+G)'
          : `Rank #${liveRank}`

  const clockSurfaceClass =
    clockState === 'flagged'
      ? 'border-[#D94842] bg-[#461A18] text-[#FFB8B5]'
      : clockState === 'low-time'
        ? 'border-[#E38B1D] bg-[#472C0C] text-[#FFD37A]'
        : isActive
          ? 'border-[#F7C744] bg-[#16120F] text-[#FFF9EE]'
          : 'border-[#3E342C] bg-[#191512] text-[#C8BBA7]'

  const mobileSubtitle = isEliminated
    ? forfeited
      ? 'Forfeited'
      : 'Fallen'
    : graceRemainingSec !== null
      ? `${graceRemainingSec}s`
      : isActive
        ? isMe
          ? 'Your Move'
          : 'Thinking'
        : queueType === '2v2_alliance'
          ? team === 'red_yellow'
            ? 'Sun Pact'
            : 'River Pact'
          : `#${liveRank}`

  return (
    <div
      data-seat-corner={seat}
      data-clock-state={clockState}
      className={`relative flex flex-col gap-1.5 rounded-2xl border-2 px-2.5 py-2 transition-all duration-150 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5 sm:px-3 ${
        isActive
          ? 'border-[#F7C744] bg-gradient-to-b from-[#362D25] to-[#26201A] shadow-[0_4px_0_#14100D,0_0_18px_rgba(247,199,68,0.22)]'
          : 'border-[#3F352D] bg-gradient-to-b from-[#2A231E] to-[#201B17] shadow-[0_3px_0_#130F0C]'
      } ${isEliminated ? 'opacity-60' : ''} ${
        align === 'right' ? 'sm:flex-row-reverse sm:text-right' : 'text-left'
      }`}
    >
      {/* Active seat top accent bar */}
      {isActive && (
        <span
          className="absolute -top-[2px] left-3 right-3 h-[3px] rounded-full"
          style={{ backgroundColor: pigment.primary }}
          aria-hidden="true"
        />
      )}

      {/* Crest + Identity */}
      <div
        className={`flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5 ${
          align === 'right' ? 'flex-row-reverse text-right sm:flex-row-reverse' : ''
        }`}
      >
        <div className="relative shrink-0">
          <CommanderCrest seat={seat} eliminated={isEliminated} size="sm" />
          {!isEliminated && liveRank === 1 && points > 0 && (
            <span
              className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-[#1B1511] bg-[#F7C744] text-[#211506]"
              title="Score leader"
            >
              <Crown className="h-2.5 w-2.5" />
            </span>
          )}
          {isEliminated && (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-[#1B1511] bg-[#D94842] text-white">
              <Skull className="h-2.5 w-2.5" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div
            className={`flex items-center gap-1.5 ${
              align === 'right' ? 'justify-end' : ''
            }`}
          >
            <span className="truncate font-display text-xs font-extrabold text-[#FFF9EE] sm:text-sm">
              {username}
            </span>
            {isMe && (
              <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wider text-[#F7C744]">
                You
              </span>
            )}
          </div>

          <div
            className={`mt-0.5 hidden items-center gap-1.5 text-[11px] sm:flex ${
              align === 'right' ? 'justify-end' : ''
            }`}
          >
            <span className={isActive ? 'font-bold text-[#F7C744]' : 'font-medium text-[#B3A693]'}>
              {statusText}
            </span>
            <span className="text-[#5C4F43]" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-0.5 font-mono font-bold tabular-nums text-[#FFF9EE]">
              <Trophy className="h-2.5 w-2.5 text-[#F6B92B]" aria-hidden="true" />
              {points}
            </span>
          </div>
        </div>
      </div>

      {/* Mobile Compact Status + Points + Clock Strip / Desktop Right Clock */}
      <div
        className={`flex items-center justify-between gap-2 sm:justify-end ${
          align === 'right' ? 'flex-row-reverse sm:flex-row' : ''
        }`}
      >
        <div className="flex items-center gap-1 text-[10px] sm:hidden">
          <span className={isActive ? 'font-bold text-[#F7C744]' : 'font-medium text-[#B3A693]'}>
            {mobileSubtitle}
          </span>
          <span className="text-[#5C4F43]" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-0.5 font-mono font-bold tabular-nums text-[#FFF9EE]">
            <Trophy className="h-2.5 w-2.5 text-[#F6B92B]" aria-hidden="true" />
            {points}
          </span>
        </div>

        <div
          className={`shrink-0 rounded-xl border-2 px-2 py-0.5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:px-2.5 sm:py-1 ${clockSurfaceClass}`}
        >
          <div className="font-mono text-xs font-bold tabular-nums leading-tight sm:text-sm">
            {clockLabel}
          </div>
          {clockState === 'low-time' && (
            <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#FFB954]">
              Low
            </div>
          )}
          {clockState === 'flagged' && (
            <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#FF8D88]">
              Out
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
