export type PlayerColor = 'red' | 'blue' | 'yellow' | 'green'
export type TeamId = 'red_yellow' | 'blue_green'
export type PieceType = 'raja' | 'gaja' | 'ashva' | 'nauka' | 'padati'
export type OfficerType = 'gaja' | 'ashva' | 'nauka'
export type DieFace = 2 | 3 | 4 | 5

export type RuleEngine = 'classic_dice' | 'sabha_diceless'
export type QueueType = '2v2_alliance' | '4p_rapid' | 'custom'
export type LadderId =
  | 'classic_dice_2v2'
  | 'classic_dice_ffa'
  | 'sabha_2v2'
  | 'sabha_ffa'

export type TimeControlType = 'fischer_5_3' | 'blitz_30s' | 'untimed'

export interface TimeControlConfig {
  type: TimeControlType
  initialMs: number
  incrementMs: number
  perMoveMs?: number
}

export interface Position {
  row: number // 0 = Rank 1 (bottom), 7 = Rank 8 (top)
  col: number // 0 = File a (left), 7 = File h (right)
}

export interface Piece {
  id: string
  type: PieceType
  color: PlayerColor // Original army color (governs Padati movement & promotion vector + origin pool)
  controlledBy: PlayerColor // Current controller (transfers on Raja capture)
  isDormant?: boolean
  dormantSincePly?: number
  dormantTarget?: OfficerType
}

export type Board = (Piece | null)[][] // 8x8 [row][col]

export interface PlayerState {
  color: PlayerColor
  team: TeamId
  isEliminated: boolean
  points: number
  rajasCaptured: number
  placement: number | null // 1..4
  eliminatedAtPly: number | null
  remainingMs: number
  consecutiveTimeouts: number
  forfeited: boolean
}

export type GamePhase = 'playing' | 'finished'

export type TerminationReason =
  | 'last_raja_standing'
  | 'chaturaji_sweep'
  | 'team_victory'
  | 'full_cycle_pass'
  | 'stagnation_40_ply'
  | 'clock_flag'
  | 'timeout_forfeit'
  | 'disconnect_forfeit'

export type MoveActionType = 'move' | 'pass' | 'timeout_random'

export interface MoveRecord {
  ply: number
  seat: PlayerColor
  actionType: MoveActionType
  dieRoll: DieFace | null
  usedRajaOverride: boolean
  notation: string
  from: Position | null
  to: Position | null
  pieceId: string | null
  pieceType: PieceType | null
  pieceOriginColor: PlayerColor | null
  capturedPieceType: PieceType | null
  capturedOriginColor: PlayerColor | null
  promotedTo: PieceType | null
  sinhasanaBonusPts: number
  vrihannaukaCaptures?: number
  autoPromotedCount?: number
  pointsAwarded: number
  timeRemainingMs: number
}

export interface CandidateMove {
  piece: Piece
  from: Position
  to: Position
  captured: Piece | null
  isPromotion: boolean
  usedRajaOverride: boolean
  sinhasanaThroneOwner: PlayerColor | null
}

export interface GameState {
  matchId: string
  ruleEngine: RuleEngine
  queueType: QueueType
  isRanked: boolean
  timeControl: TimeControlConfig
  board: Board
  players: Record<PlayerColor, PlayerState>
  turnOrder: PlayerColor[]
  currentTurn: PlayerColor
  currentRoll: DieFace | null
  ply: number
  consecutivePasses: number
  pliesSinceCaptureOrPawn: number
  sinhasanaClaims: Partial<Record<PlayerColor, PlayerColor>> // throneOwner -> claimant
  moves: MoveRecord[]
  phase: GamePhase
  terminationReason: TerminationReason | null
  winningTeam: TeamId | null
  winnerSeat: PlayerColor | null
  transcriptHash: string | null
}
