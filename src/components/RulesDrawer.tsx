import MiniaturePreview from './MiniaturePreview'
import SlideOverDrawer from './SlideOverDrawer'
import GameButton from './game-ui/GameButton'
import GameSlab from './game-ui/GameSlab'

interface RulesDrawerProps {
  open: boolean
  onClose: () => void
  onLaunchAcademy?: () => void
}

const PIECE_TABLE = [
  {
    type: 'nauka' as const,
    name: 'Nauka (Boat)',
    start: 'Corners (a1, h1, h8, a8)',
    move: '2 squares diagonally (leaps over any unit)',
    parity: '2',
    points: '+2',
  },
  {
    type: 'ashva' as const,
    name: 'Ashva (Horse)',
    start: '2nd Squares',
    move: 'Standard Knight L-jump',
    parity: '3',
    points: '+3',
  },
  {
    type: 'gaja' as const,
    name: 'Gaja (Elephant)',
    start: '3rd Squares',
    move: 'Orthogonal Rook slide',
    parity: '4',
    points: '+4',
  },
  {
    type: 'padati' as const,
    name: 'Padati (Foot Soldier)',
    start: '4-Piece Vanguard',
    move: '1 step forward · captures 1 diag forward',
    parity: '5',
    points: '+1',
  },
  {
    type: 'raja' as const,
    name: 'Raja (King)',
    start: 'Thrones (d1, h4, e8, a5)',
    move: '1 square any direction (cannot enter attack)',
    parity: 'Any',
    points: '+5',
  },
]

export default function RulesDrawer({ open, onClose, onLaunchAcademy }: RulesDrawerProps) {
  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="Rules of Play"
      subtitle="Classical Tithitattva Chaturaji · Authoritative Table Specification"
      maxWidthClass="max-w-2xl"
      headerActions={
        onLaunchAcademy ? (
          <GameButton
            variant="gold"
            size="sm"
            onClick={() => {
              onClose()
              onLaunchAcademy()
            }}
          >
            Interactive Tutorial
          </GameButton>
        ) : undefined
      }
    >
      <div className="space-y-5 text-sm leading-relaxed text-[#E4DAC9]">
        <GameSlab surface="dark" className="space-y-2.5 p-4">
          <h3 className="font-display text-base font-extrabold text-[#FFD35A]">
            Dual Rule Engines
          </h3>
          <p className="text-xs leading-relaxed text-[#D7C9B5] sm:text-sm">
            <strong className="text-[#FFF9EE]">Classic Pashaka Dice:</strong> Each turn casts the
            four-sided oblong stick (<span className="font-mono text-[#FFD35A]">2–5</span>) to
            unlock a division, with a universal{' '}
            <strong className="text-[#FFF9EE]">Raja Override</strong> allowing your King to move on
            any roll. <em>Pass Turn</em> unlocks strictly when zero legal moves exist.
          </p>
          <p className="text-xs leading-relaxed text-[#D7C9B5] sm:text-sm">
            <strong className="text-[#FFF9EE]">Sabha Diceless Arena:</strong> Pure deterministic
            strategy with no stick rolls—command any piece on every turn. Required for sponsored
            tournament cups.
          </p>
        </GameSlab>

        <GameSlab surface="dark" className="space-y-3 p-4">
          <h3 className="font-display text-base font-extrabold text-[#FFD35A]">
            Divisions, Movement &amp; Pashaka Parity
          </h3>
          <div className="overflow-x-auto rounded-xl border border-[#3E332A] bg-[#16120F]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#3E332A] text-[#B3A693]">
                  <th className="px-3.5 py-2.5 font-bold">Piece</th>
                  <th className="px-3.5 py-2.5 font-bold">Movement</th>
                  <th className="px-3.5 py-2.5 text-right font-bold">Die</th>
                  <th className="px-3.5 py-2.5 text-right font-bold">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2B231C]">
                {PIECE_TABLE.map((row) => (
                  <tr key={row.name}>
                    <td className="px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <MiniaturePreview
                          type={row.type}
                          controllerColor="yellow"
                          size={32}
                          bucketPx={64}
                          className="shrink-0"
                        />
                        <div>
                          <div className="font-bold text-[#FFF9EE]">{row.name}</div>
                          <div className="text-[11px] text-[#9E9180]">{row.start}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-[#D7C9B5]">{row.move}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-[#FFD35A]">
                      {row.parity}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-[#2EB374]">
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GameSlab>

        <GameSlab surface="dark" className="space-y-2 p-4">
          <h3 className="font-display text-base font-extrabold text-[#FFD35A]">
            Promotion &amp; Dormant Padati
          </h3>
          <p className="text-xs leading-relaxed text-[#D7C9B5] sm:text-sm">
            Each <strong className="text-[#FFF9EE]">Padati</strong> marches toward the opposite edge
            of its origin army (indicated by the directional chevron on its base). Reaching that
            edge promotes according to landing coordinate (
            <strong className="text-[#FFF9EE]">1st/8th</strong> → Nauka,{' '}
            <strong className="text-[#FFF9EE]">2nd/7th</strong> → Ashva,{' '}
            <strong className="text-[#FFF9EE]">3rd–6th</strong> → Gaja) only if that origin officer
            has already been captured. Otherwise it waits as a brass-ringed{' '}
            <strong className="text-[#FFF9EE]">Dormant</strong> piece until that officer falls, then
            auto-promotes immediately.
          </p>
        </GameSlab>

        <GameSlab surface="dark" className="space-y-2.5 p-4">
          <h3 className="font-display text-base font-extrabold text-[#FFD35A]">
            Capture Succession &amp; Royal Triumphs
          </h3>
          <ul className="space-y-2 text-xs leading-relaxed text-[#D7C9B5] sm:text-sm">
            <li>
              <strong className="text-[#FFF9EE]">Conquered Armies:</strong> Capturing an enemy{' '}
              <strong className="text-[#FFF9EE]">Raja</strong> eliminates that seat and transfers
              all of its surviving pieces—marked with an origin-color collar—under your command.
            </li>
            <li>
              <strong className="text-[#FFF9EE]">Sinhasana (+3 pts):</strong> Moving your Raja onto
              an empty Throne square belonging to an eliminated Raja awards an immediate 3-point
              bonus.
            </li>
            <li>
              <strong className="text-[#FFF9EE]">Vrihannauka (+2 pts per hostile Boat):</strong>{' '}
              Completing a 2×2 square of four Nauka Boats sweeps every hostile Boat inside that
              formation while sparing your allies.
            </li>
            <li>
              <strong className="text-[#FFF9EE]">Chaturaji Sweep (+10 pts):</strong> Capturing all
              three opposing Rajas in a 4-player free-for-all ends the match immediately with a +10
              sweep bonus.
            </li>
          </ul>
        </GameSlab>
      </div>
    </SlideOverDrawer>
  )
}
