import type { HTMLAttributes, ReactNode } from 'react'

export interface GameSlabProps extends HTMLAttributes<HTMLDivElement> {
  surface?: 'dark' | 'ivory'
  children: ReactNode
}

export default function GameSlab({
  surface = 'dark',
  className = '',
  children,
  ...rest
}: GameSlabProps) {
  const baseClass =
    surface === 'ivory'
      ? 'slab-ivory text-[#1E1915]'
      : 'slab-dark text-[#FFF9EE]'
  return (
    <div className={`rounded-2xl ${baseClass} ${className}`} {...rest}>
      {children}
    </div>
  )
}
