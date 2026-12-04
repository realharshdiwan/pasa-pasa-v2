import { Crown, ShieldAlert, Sparkles, Swords } from 'lucide-react'
import type { EventCallout } from '../../utils/gameEvents'
import { SEAT_PIGMENTS } from '../../utils/pieceArt'

interface TacticalBannerOverlayProps {
  callout: EventCallout
}

export default function TacticalBannerOverlay({ callout }: TacticalBannerOverlayProps) {
  const seatPigment = SEAT_PIGMENTS[callout.seat]

  const toneStyle =
    callout.tone === 'danger'
      ? 'border-[#D94842] bg-gradient-to-r from-[#451715] via-[#2F1413] to-[#261615] text-[#FFE8E7]'
      : callout.tone === 'warning'
        ? 'border-[#E38B1D] bg-gradient-to-r from-[#462B0C] via-[#2E1F10] to-[#241B12] text-[#FFF1D6]'
        : callout.tone === 'success'
          ? 'border-[#2EB374] bg-gradient-to-r from-[#133C29] via-[#172B21] to-[#1A221D] text-[#E6FFF2]'
          : 'border-[#F7C744] bg-gradient-to-r from-[#47330F] via-[#2D2315] to-[#231C16] text-[#FFF6DC]'

  const Icon =
    callout.kind === 'chaturaji' || callout.kind === 'sinhasana'
      ? Crown
      : callout.kind === 'raja_elimination'
        ? Swords
        : callout.tone === 'warning' || callout.tone === 'danger'
          ? ShieldAlert
          : Sparkles

  return (
    <div
      key={callout.id}
      aria-live="polite"
      data-testid="event-callout"
      className={`animate-banner-pop flex items-center gap-3 rounded-2xl border-2 px-4 py-3 shadow-[0_4px_0_#120E0B,0_10px_22px_rgba(0,0,0,0.36)] ${toneStyle}`}
    >
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#1B1511] shadow-[0_2px_0_#1B1511]"
        style={{ backgroundColor: seatPigment.primary }}
      >
        <Icon className="h-4.5 w-4.5 text-[#FFF9EE]" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-display text-sm font-extrabold tracking-tight">
            {callout.title}
          </span>
          {callout.pointsDelta > 0 && (
            <span className="shrink-0 font-mono text-xs font-extrabold tabular-nums text-[#FFD35A]">
              +{callout.pointsDelta} PTS
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs leading-snug opacity-90">{callout.detail}</p>
      </div>
    </div>
  )
}
