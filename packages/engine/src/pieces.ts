import { PLAYER_TEAMS } from './board'
import type { DieFace, PieceType, PlayerColor, QueueType } from './types'

export const PIECE_CAPTURE_POINTS: Record<PieceType, number> = {
  raja: 5,
  gaja: 4,
  ashva: 3,
  nauka: 2,
  padati: 1,
}

export const PIECE_SANSKRIT_NAMES: Record<PieceType, string> = {
  raja: 'Raja',
  gaja: 'Gaja',
  ashva: 'Ashva',
  nauka: 'Nauka',
  padati: 'Padati',
}

export const PIECE_ENGLISH_NAMES: Record<PieceType, string> = {
  raja: 'King',
  gaja: 'Elephant',
  ashva: 'Horse',
  nauka: 'Boat',
  padati: 'Foot Soldier',
}

// RULES.md v2.1 Section 3: 2=Nauka, 3=Ashva, 4=Gaja, 5=Padati
export const DIE_FACE_TO_PIECE: Record<DieFace, Exclude<PieceType, 'raja'>> = {
  2: 'nauka',
  3: 'ashva',
  4: 'gaja',
  5: 'padati',
}

export const DIE_FACES: readonly DieFace[] = [2, 3, 4, 5]

export function getPieceTypeForDieFace(face: DieFace): Exclude<PieceType, 'raja'> {
  return DIE_FACE_TO_PIECE[face]
}

export function getCapturePoints(type: PieceType): number {
  return PIECE_CAPTURE_POINTS[type]
}

export function arePlayersAllied(
  a: PlayerColor,
  b: PlayerColor,
  queueType: QueueType,
): boolean {
  if (a === b) return true
  if (queueType !== '2v2_alliance') return false
  return PLAYER_TEAMS[a] === PLAYER_TEAMS[b]
}

export function canCaptureTarget(
  attacker: PlayerColor,
  target: PlayerColor,
  queueType: QueueType,
): boolean {
  return !arePlayersAllied(attacker, target, queueType)
}

/**
 * Generates an unbiased oblong 4-sided Pashaka stick roll using Web Crypto CSPRNG.
 */
export function rollCryptographicPashaka(): DieFace {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return DIE_FACES[buf[0] % 4]
}
