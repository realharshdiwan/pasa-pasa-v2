import type { PlayerColor } from '@pasa/engine'
import { SEAT_PIGMENTS } from '../../utils/pieceArt'

interface CommanderCrestProps {
  seat: PlayerColor
  eliminated?: boolean
  size?: 'sm' | 'md' | 'lg'
}

const SIZE_MAP = {
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-11 w-11',
}

export default function CommanderCrest({
  seat,
  eliminated = false,
  size = 'md',
}: CommanderCrestProps) {
  const pigment = SEAT_PIGMENTS[seat]

  return (
    <div
      className={`relative shrink-0 ${SIZE_MAP[size]} ${eliminated ? 'grayscale opacity-65' : ''}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="h-full w-full drop-shadow-[0_2px_0_rgba(18,14,11,0.75)]">
        {/* Outer shield frame */}
        <path
          d="M20 3 L34 8.5 V20 C34 28.5 27.6 34.2 20 37 C12.4 34.2 6 28.5 6 20 V8.5 Z"
          fill={pigment.rim}
          stroke="#1B1511"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Inner sunlit bevel face */}
        <path
          d="M20 5.8 L31.2 10.3 V19.8 C31.2 26.8 26.1 31.6 20 34.1 C13.9 31.6 8.8 26.8 8.8 19.8 V10.3 Z"
          fill={pigment.primary}
        />
        {/* Top specular facet */}
        <path
          d="M20 5.8 L31.2 10.3 L29.6 13.6 L20 9.8 L10.4 13.6 L8.8 10.3 Z"
          fill="rgba(255,255,255,0.22)"
        />

        {/* Distinct heritage emblem per army */}
        {seat === 'red' && (
          <path
            d="M20 11 L24 16 L26 22 H14 L16 16 Z M14 23.5 H26 V26 H14 Z"
            fill="#FFF9EE"
          />
        )}
        {seat === 'blue' && (
          <path
            d="M20 11 C24.5 13 26.5 18 24 23 C22.5 26 18 26.5 15.5 24 C13.5 21.8 14.5 18 17.5 17 C19.8 16.2 21.5 18 20.5 20.2 C19.8 21.5 18.2 21.3 17.8 20"
            fill="none"
            stroke="#FFF9EE"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        )}
        {seat === 'yellow' && (
          <g fill="#211506">
            <circle cx="20" cy="19.5" r="4.3" />
            <path
              d="M20 11 V13.5 M20 25.5 V28 M12 19.5 H14.5 M25.5 19.5 H28 M14.3 13.8 L16.1 15.6 M23.9 23.4 L25.7 25.2 M25.7 13.8 L23.9 15.6 M16.1 23.4 L14.3 25.2"
              stroke="#211506"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        )}
        {seat === 'green' && (
          <g fill="none" stroke="#FFF9EE" strokeWidth="2">
            <circle cx="20" cy="19.5" r="6.2" />
            <circle cx="20" cy="19.5" r="1.8" fill="#FFF9EE" />
            <path d="M20 13.3 V25.7 M13.8 19.5 H26.2" strokeWidth="1.6" />
          </g>
        )}
      </svg>
    </div>
  )
}
