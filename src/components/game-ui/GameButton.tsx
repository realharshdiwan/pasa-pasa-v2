import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type GameButtonVariant = 'gold' | 'emerald' | 'slate' | 'ivory' | 'crimson'
export type GameButtonSize = 'sm' | 'md' | 'lg'

export interface GameButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GameButtonVariant
  size?: GameButtonSize
  children: ReactNode
}

const VARIANT_CLASSES: Record<GameButtonVariant, string> = {
  gold: 'btn-game-gold disabled:bg-[#3A3128] disabled:bg-none disabled:text-[#8E8171] disabled:border-[#241E19] disabled:text-shadow-none',
  emerald:
    'btn-game-emerald disabled:bg-[#2F3733] disabled:bg-none disabled:text-[#7E8D85] disabled:border-[#1E2421] disabled:text-shadow-none',
  slate:
    'btn-game-slate disabled:bg-[#241F1B] disabled:bg-none disabled:text-[#7B7064] disabled:border-[#1A1512]',
  ivory:
    'btn-game-ivory disabled:bg-[#CFC4B2] disabled:bg-none disabled:text-[#7B7064] disabled:border-[#8D806C]',
  crimson:
    'btn-game-crimson disabled:bg-[#3D2524] disabled:bg-none disabled:text-[#8E6D6C] disabled:border-[#241414]',
}

const SIZE_CLASSES: Record<GameButtonSize, string> = {
  sm: 'min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs',
  md: 'min-h-[44px] rounded-xl px-4.5 py-2 text-xs sm:text-sm',
  lg: 'min-h-[54px] rounded-2xl px-6 py-3 text-sm sm:text-base',
}

export default function GameButton({
  variant = 'slate',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}: GameButtonProps) {
  return (
    <button
      type={type}
      className={`btn-game inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 font-display font-extrabold tracking-tight disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}
