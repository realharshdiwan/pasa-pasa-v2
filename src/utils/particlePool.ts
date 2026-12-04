export interface PooledParticle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  radius: number
  color: string
}

export const PARTICLE_POOL_CAPACITY = 48

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export class ParticlePool {
  readonly items: PooledParticle[]
  private cursor = 0

  constructor(capacity = PARTICLE_POOL_CAPACITY) {
    this.items = Array.from({ length: capacity }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.5,
      radius: 2.5,
      color: '#F7C744',
    }))
  }

  emitBurst(params: {
    x: number
    y: number
    count: number
    colors: readonly string[]
    speedMin: number
    speedMax: number
    radiusMin?: number
    radiusMax?: number
    lifeSec?: number
  }): void {
    if (prefersReducedMotion()) return

    const {
      x,
      y,
      count,
      colors,
      speedMin,
      speedMax,
      radiusMin = 2,
      radiusMax = 4.2,
      lifeSec = 0.48,
    } = params

    for (let i = 0; i < count; i += 1) {
      const slot = this.items[this.cursor]
      this.cursor = (this.cursor + 1) % this.items.length

      const angle = (Math.PI * 2 * i) / Math.max(1, count) + (i % 3) * 0.22
      const speed = speedMin + ((i * 37) % 100) / 100 * (speedMax - speedMin)
      const rad = radiusMin + ((i * 19) % 100) / 100 * (radiusMax - radiusMin)

      slot.active = true
      slot.x = x
      slot.y = y
      slot.vx = Math.cos(angle) * speed
      slot.vy = Math.sin(angle) * speed - 18
      slot.life = lifeSec
      slot.maxLife = lifeSec
      slot.radius = rad
      slot.color = colors[i % colors.length]
    }
  }

  step(dtSec: number): boolean {
    let anyActive = false
    for (let i = 0; i < this.items.length; i += 1) {
      const p = this.items[i]
      if (!p.active) continue
      p.life -= dtSec
      if (p.life <= 0) {
        p.active = false
        continue
      }
      anyActive = true
      p.vy += 120 * dtSec
      p.x += p.vx * dtSec
      p.y += p.vy * dtSec
    }
    return anyActive
  }

  clear(): void {
    for (let i = 0; i < this.items.length; i += 1) {
      this.items[i].active = false
    }
  }
}
