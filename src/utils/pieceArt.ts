export type SeatColor = 'red' | 'blue' | 'yellow' | 'green';
export type PieceType = 'raja' | 'gaja' | 'ashva' | 'nauka' | 'padati';
export type PieceSetId = 'traditional_carved' | 'minimal_war_room';

export interface SculptedPieceSpec {
  /** Solid outer silhouette centered on x = 12.0 and anchored at y = 19.6 */
  bodyPath: string;
  /** Stroked inner relief linework (ivory or gold) — never collapses at small sizes */
  detailPath: string;
  /** Height scale relative to tileSize (balanced ~11% top & bottom tile margins) */
  heightRatio: number;
}

export interface SeatPigment {
  /** Primary mineral pigment fill */
  primary: string;
  /** Top-left sunlit specular pigment for 2.5D sculpted volume */
  highlight: string;
  /** Darker rim/extrusion shade */
  rim: string;
  /** Origin-army deck indicator (high-contrast variant for conquered pieces) */
  originRing: string;
  /** Rim accessibility notch angle in degrees */
  notchAngleDeg: number;
  /** Pawn forward vector angle in degrees (0 = Up, 90 = Right, 180 = Down, 270 = Left) */
  pawnAngleDeg: number;
}

export const SEAT_PIGMENTS: Record<SeatColor, SeatPigment> = {
  red: {
    primary: '#E04842',    // Vivid Vermilion Red Army
    highlight: '#FF7D77',
    rim: '#8A231E',
    originRing: '#FFA8A3',
    notchAngleDeg: 0,      // 12 o'clock
    pawnAngleDeg: 0,       // Up (↑)
  },
  blue: {
    primary: '#2F86EB',    // Vivid Sapphire Blue Army
    highlight: '#6FB4FF',
    rim: '#194B8B',
    originRing: '#99CAFF',
    notchAngleDeg: 90,     // 3 o'clock
    pawnAngleDeg: 270,     // Left (←)
  },
  yellow: {
    primary: '#EBB528',    // Vivid Saffron Gold Army
    highlight: '#FFE073',
    rim: '#8F620A',
    originRing: '#FFF0A8',
    notchAngleDeg: 180,    // 6 o'clock
    pawnAngleDeg: 180,     // Down (↓)
  },
  green: {
    primary: '#2EB374',    // Vivid Jade Green Army
    highlight: '#68DF9F',
    rim: '#155E3B',
    originRing: '#9AEBC2',
    notchAngleDeg: 270,    // 9 o'clock
    pawnAngleDeg: 90,      // Right (→)
  },
};

export const PIECE_PALETTE = {
  ivoryGlyph: '#FFFDF7',
  ivoryStroke: '#EFE5D2',
  warmBone: '#FAF3E6',
  goldLeaf: '#F7C744',
  darkOutline: '#1A1410',
  dormantBrass: '#E38B1D',
  contactShadow: 'rgba(12, 9, 7, 0.44)',
  movableGlow: '#F7C744',
  threatRed: '#E04842',
} as const;

export const SCULPTED_TRADITIONAL_SET: Record<PieceType, SculptedPieceSpec> = {
  // Stepped Chhatri royal canopy with seamless lotus dome spire & arched doorway
  raja: {
    heightRatio: 0.68,
    bodyPath: [
      'M12 2.2 L13.2 4.5 Q16.4 5.9 17.7 8.6 L18.2 10.0 H5.8 L6.3 8.6 Q7.6 5.9 10.8 4.5 Z',
      'M7.7 10.0 H16.3 V17.4 H7.7 Z',
      'M6.0 17.4 H18.0 L18.6 19.6 H5.4 Z',
    ].join(' '),
    detailPath: 'M9.7 17.4 V13.0 Q12 11.2 14.3 13.0 V17.4 M7.4 10.0 H16.6 M10.5 5.8 Q12 5.1 13.5 5.8',
  },

  // Towering War Elephant centered cleanly with royal howdah & graceful trunk
  gaja: {
    heightRatio: 0.64,
    bodyPath: [
      'M7.4 4.3 H13.5 V6.8 H7.4 Z',
      'M6.1 17.8 V11.4 C6.1 7.9 8.5 6.3 11.8 6.3 C14.6 6.3 16.4 7.7 16.8 10.2',
      'C17.1 11.9 18.0 12.8 18.6 12.1 C18.9 11.7 18.6 11.0 18.1 11.2',
      'C18.6 10.4 19.4 10.9 19.3 12.2 C19.2 13.6 17.8 14.3 16.4 13.7',
      'C15.7 13.4 15.2 12.9 14.8 12.4 V17.8 H12.4 V14.0 H8.8 V17.8 Z',
      'M5.9 17.8 H18.1 L18.5 19.6 H5.5 Z',
    ].join(' '),
    detailPath: 'M7.9 6.8 H13.0 V9.5 H7.9 Z M15.0 11.8 Q16.6 12.6 17.8 11.6',
  },

  // Noble Marwari stallion bust centered on x=12.0 with mane & bridle relief
  ashva: {
    heightRatio: 0.65,
    bodyPath: [
      'M7.1 17.6 C7.0 13.0 8.1 9.0 10.4 6.6 L9.6 3.3',
      'C10.7 3.6 11.6 4.5 12.0 5.6 C12.5 4.4 13.5 3.6 14.6 3.3 L13.8 6.2',
      'C16.3 7.1 18.2 9.2 18.6 11.6 C18.8 12.7 18.0 13.6 16.9 13.5 L14.0 13.0',
      'C13.0 14.1 13.3 16.0 15.2 17.6 Z',
      'M5.9 17.6 H18.1 L18.5 19.6 H5.5 Z',
    ].join(' '),
    detailPath: 'M9.6 7.5 C8.6 10.2 8.4 13.2 8.8 16.0 M14.8 9.2 L16.6 11.5',
  },

  // Sleek Mayurpankhi river boat hull with central mast, twin sails & waterline curve
  nauka: {
    heightRatio: 0.62,
    bodyPath: [
      'M11.4 3.4 H12.6 V13.8 H11.4 Z',
      'M13.2 4.4 L17.6 12.6 H13.2 Z',
      'M10.8 6.0 L7.0 12.6 H10.8 Z',
      'M4.3 13.6 C6.3 14.7 9.1 15.2 12.0 15.2 C14.9 15.2 17.7 14.7 19.7 13.6',
      'C18.6 17.4 15.8 19.6 12.0 19.6 C8.2 19.6 5.4 17.4 4.3 13.6 Z',
    ].join(' '),
    detailPath: 'M6.6 16.4 Q12 17.5 17.4 16.4',
  },

  // Balanced Kshatriya foot soldier with plumed helm & tapered dhal shield torso
  padati: {
    heightRatio: 0.52,
    bodyPath: [
      'M12 4.2 L13.1 6.0 C14.2 6.4 14.7 7.4 14.7 8.5 C14.7 10.0 13.5 11.1 12.0 11.1 C10.5 11.1 9.3 10.0 9.3 8.5 C9.3 7.4 9.8 6.4 10.9 6.0 Z',
      'M7.5 13.2 C7.5 11.6 9.4 11.1 12.0 11.1 C14.6 11.1 16.5 11.6 16.5 13.2 C16.5 15.6 14.8 17.2 12.0 18.0 C9.2 17.2 7.5 15.6 7.5 13.2 Z',
      'M6.5 17.8 H17.5 L18.1 19.6 H5.9 Z',
    ].join(' '),
    detailPath: 'M12 12.7 L13.5 14.5 L12 16.3 L10.5 14.5 Z M10.6 11.1 H13.4',
  },
};

export const SCULPTED_MINIMAL_SET: Record<PieceType, SculptedPieceSpec> = {
  raja: {
    heightRatio: 0.66,
    bodyPath: [
      'M12 2.4 L14.2 5.4 H9.8 Z',
      'M7.8 6.2 H16.2 V9.8 H14.6 V17.4 H9.4 V9.8 H7.8 Z',
      'M6.0 17.4 H18.0 L18.4 19.6 H5.6 Z',
    ].join(' '),
    detailPath: 'M9.4 9.8 H14.6 M12 11.4 V16.2 M10.2 13.4 H13.8',
  },

  gaja: {
    heightRatio: 0.62,
    bodyPath: [
      'M6.8 4.8 H9.4 V7.2 H10.8 V4.8 H13.2 V7.2 H14.6 V4.8 H17.2 V9.2 L15.6 10.8 V17.6 H8.4 V10.8 L6.8 9.2 Z',
      'M6.0 17.6 H18.0 L18.4 19.6 H5.6 Z',
    ].join(' '),
    detailPath: 'M8.6 10.4 H15.4 M10.6 12.4 H13.4 V17.2',
  },

  ashva: {
    heightRatio: 0.63,
    bodyPath: [
      'M7.0 17.6 L9.2 6.2 L12.0 3.4 L17.6 7.8 L16.0 11.4 L12.6 10.4 L14.4 17.6 Z',
      'M6.0 17.6 H18.0 L18.4 19.6 H5.6 Z',
    ].join(' '),
    detailPath: 'M10.4 7.2 L14.2 8.1 M9.8 11.2 L11.5 16.0',
  },

  nauka: {
    heightRatio: 0.61,
    bodyPath: [
      'M12 3.4 L17.2 13.4 H12.5 V14.6 H11.5 V13.4 H6.8 Z',
      'M4.8 14.6 H19.2 L17.4 19.6 H6.6 Z',
    ].join(' '),
    detailPath: 'M12 5.6 V13.2 M7.6 16.8 H16.4',
  },

  padati: {
    heightRatio: 0.51,
    bodyPath: [
      'M12 5.0 L16.0 12.8 L14.6 17.6 H9.4 L8.0 12.8 Z',
      'M6.6 17.6 H17.4 L18.0 19.6 H6.0 Z',
    ].join(' '),
    detailPath: 'M12 10.6 L13.5 13.0 L12 15.4 L10.5 13.0 Z',
  },
};

export const SCULPTED_PIECE_SETS: Record<PieceSetId, Record<PieceType, SculptedPieceSpec>> = {
  traditional_carved: SCULPTED_TRADITIONAL_SET,
  minimal_war_room: SCULPTED_MINIMAL_SET,
};

/**
 * Deterministic cache key for Konva bitmap caching (`group.cache()`).
 */
export function getPieceCacheKey(params: {
  pieceSet: PieceSetId;
  type: PieceType;
  controllerColor: SeatColor;
  originColor: SeatColor;
  isDormant: boolean;
  isMovable: boolean;
  isThreatened?: boolean;
  pawnAngleDeg?: number;
}): string {
  const {
    pieceSet,
    type,
    controllerColor,
    originColor,
    isDormant,
    isMovable,
    isThreatened = false,
    pawnAngleDeg = 0,
  } = params;
  return `${pieceSet}:${type}:${controllerColor}:${originColor}:${isDormant ? 1 : 0}:${isMovable ? 1 : 0}:${isThreatened ? 1 : 0}:${pawnAngleDeg}`;
}
