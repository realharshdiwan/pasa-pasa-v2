import type { SoundPackId } from './cosmetics'

let audioCtx: AudioContext | null = null
let muted = false
let activeSoundPack: SoundPackId = 'classic'

export function setActiveSoundPack(pack: SoundPackId): void {
  activeSoundPack = pack
}

export function getActiveSoundPack(): SoundPackId {
  return activeSoundPack
}

function getAudioContext(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!audioCtx) {
    audioCtx = new Ctx()
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

export function setAudioMuted(nextMuted: boolean): void {
  muted = nextMuted
}

export function isAudioMuted(): boolean {
  return muted
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  volume = 0.14,
  delay = 0,
): void {
  const ctx = getAudioContext()
  if (!ctx) return
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const start = ctx.currentTime + delay
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.linearRampToValueAtTime(volume, start + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(start)
  osc.stop(start + duration)
}

/**
 * Procedural wooden/ivory or temple-bronze clack synthesis for the oblong Pashaka stick roll.
 */
export function playPashakaClack(stepIndex = 0): void {
  const ctx = getAudioContext()
  if (!ctx) return

  const isConchPack = activeSoundPack === 'vrihannauka_wave'
  const baseFreq = (isConchPack ? 390 : 320) + (stepIndex % 3) * 55
  playTone(baseFreq, isConchPack ? 0.06 : 0.045, isConchPack ? 'sine' : 'triangle', 0.15, 0)
  playTone(baseFreq * (isConchPack ? 2.25 : 1.9), 0.035, 'sine', 0.08, 0.012)

  // Short filtered click transient
  const len = Math.floor(ctx.sampleRate * 0.025)
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
  const ch = buffer.getChannelData(0)
  for (let i = 0; i < len; i += 1) {
    ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25))
  }
  const src = ctx.createBufferSource()
  src.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = isConchPack ? 2250 : 1800
  const gain = ctx.createGain()
  gain.gain.value = 0.12
  src.connect(filter)
  filter.connect(gain)
  gain.connect(ctx.destination)
  src.start()
}

export function playDieResultSound(): void {
  if (activeSoundPack === 'vrihannauka_wave') {
    playTone(587.33, 0.11, 'sine', 0.13, 0)
    playTone(880, 0.16, 'triangle', 0.12, 0.06)
    return
  }
  playTone(523.25, 0.08, 'triangle', 0.12, 0)
  playTone(659.25, 0.12, 'triangle', 0.14, 0.06)
}

export function playMoveSound(): void {
  if (activeSoundPack === 'vrihannauka_wave') {
    playTone(293.66, 0.07, 'sine', 0.13, 0)
    playTone(440, 0.06, 'sine', 0.07, 0.018)
    return
  }
  playTone(260, 0.06, 'triangle', 0.14, 0)
  playTone(340, 0.05, 'sine', 0.08, 0.015)
}

export function playCaptureSound(): void {
  if (activeSoundPack === 'vrihannauka_wave') {
    playTone(220, 0.12, 'triangle', 0.14, 0)
    playTone(329.63, 0.15, 'sine', 0.12, 0.03)
    return
  }
  playTone(190, 0.09, 'sawtooth', 0.12, 0)
  playTone(130, 0.12, 'triangle', 0.15, 0.03)
}

export function playRajaCaptureSound(): void {
  if (activeSoundPack === 'vrihannauka_wave') {
    playTone(261.63, 0.18, 'triangle', 0.15, 0)
    playTone(392.0, 0.22, 'sine', 0.15, 0.08)
    playTone(523.25, 0.34, 'sine', 0.16, 0.16)
    return
  }
  playTone(220, 0.14, 'sawtooth', 0.14, 0)
  playTone(330, 0.18, 'triangle', 0.15, 0.08)
  playTone(440, 0.26, 'triangle', 0.16, 0.16)
}

export function playSinhasanaSound(): void {
  if (activeSoundPack === 'vrihannauka_wave') {
    // Shankha conch resonant fifths
    playTone(392.0, 0.22, 'sine', 0.15, 0)
    playTone(587.33, 0.26, 'triangle', 0.14, 0.07)
    playTone(783.99, 0.34, 'sine', 0.15, 0.15)
    return
  }
  playTone(440, 0.12, 'triangle', 0.13, 0)
  playTone(554.37, 0.14, 'triangle', 0.13, 0.07)
  playTone(659.25, 0.22, 'sine', 0.15, 0.14)
}

export function playPassTurnSound(): void {
  playTone(280, 0.08, 'sine', 0.1, 0)
  playTone(220, 0.11, 'sine', 0.09, 0.06)
}

export function playVrihannaukaSound(): void {
  if (activeSoundPack === 'vrihannauka_wave') {
    // Ganga ripple arpeggio + temple conch overtone
    playTone(392.0, 0.14, 'sine', 0.15, 0)
    playTone(493.88, 0.15, 'sine', 0.14, 0.055)
    playTone(587.33, 0.18, 'triangle', 0.15, 0.11)
    playTone(783.99, 0.28, 'sine', 0.16, 0.17)
    playTone(987.77, 0.32, 'sine', 0.12, 0.23)
    return
  }
  playTone(392, 0.09, 'sine', 0.14, 0)
  playTone(493.88, 0.11, 'triangle', 0.14, 0.06)
  playTone(587.33, 0.14, 'triangle', 0.15, 0.12)
  playTone(783.99, 0.24, 'sine', 0.16, 0.18)
}

export function playAutoPromoteSound(): void {
  playTone(587.33, 0.08, 'triangle', 0.12, 0)
  playTone(880, 0.16, 'sine', 0.13, 0.07)
}
