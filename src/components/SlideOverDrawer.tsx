import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface SlideOverDrawerProps {
  open: boolean
  title: string
  subtitle?: string
  maxWidthClass?: string
  onClose: () => void
  headerActions?: ReactNode
  children: ReactNode
}

export default function SlideOverDrawer({
  open,
  title,
  subtitle,
  maxWidthClass = 'max-w-4xl',
  onClose,
  headerActions,
  children,
}: SlideOverDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtnRef.current?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0B0907]/75 transition-opacity duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={`flex h-full w-full ${maxWidthClass} flex-col border-l-2 border-[#483D34] bg-[#1A1512] text-[#FFF9EE] shadow-2xl transition-transform duration-200`}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 border-b-2 border-[#3A3028] bg-[#241D18] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display truncate text-xl font-extrabold text-[#FFF9EE] sm:text-2xl">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-[#C2B5A2]">{subtitle}</p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {headerActions}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="btn-game btn-game-slate flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl px-3 text-xs font-extrabold"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-6">{children}</div>
      </div>
    </div>
  )
}
