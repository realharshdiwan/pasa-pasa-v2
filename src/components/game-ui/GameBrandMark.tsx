interface GameBrandMarkProps {
  compact?: boolean
}

export default function GameBrandMark({ compact = false }: GameBrandMarkProps) {
  return (
    <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#1B1511] bg-gradient-to-b from-[#FFD35A] to-[#DF9112] shadow-[inset_0_1.5px_0_rgba(255,255,255,0.6),0_3px_0_#8B5205]">
        <svg viewBox="0 0 32 32" className="h-6 w-6 text-[#211506]" aria-hidden="true">
          <rect
            x="4"
            y="10"
            width="24"
            height="12"
            rx="3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          />
          <circle cx="10.5" cy="16" r="2" fill="currentColor" />
          <circle cx="16" cy="16" r="2" fill="#B62D26" />
          <circle cx="21.5" cy="16" r="2" fill="currentColor" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-xl font-extrabold tracking-tight text-[#FFF9EE] sm:text-2xl">
            PASA
          </span>
          <span className="text-[10px] font-bold tracking-[0.18em] text-[#D7A859] uppercase">
            Chaturaji
          </span>
        </div>
      )}
    </div>
  )
}
