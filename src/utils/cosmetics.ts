import type { PlayerColor } from '@pasa/engine'
import { PIECE_PALETTE, SEAT_PIGMENTS, type PieceSetId as ArtPieceSetId } from './pieceArt'

export type BoardThemeId =
  | 'classic_sandstone'
  | 'obsidian_brass'
  | 'sumi_ink_paper'
  | 'rosewood_ivory'

export type StickSkinId =
  | 'carved_ivory'
  | 'brushed_brass'
  | 'sandstone'
  | 'gold_rosewood'

export type PieceSetId =
  | 'traditional_carved'
  | 'minimal_war_room'
  | 'gilded_royal'
  | 'ganga_terracotta'

export type FlourishId = 'classic' | 'vrihannauka_wave'
export type SoundPackId = 'classic' | 'vrihannauka_wave'
export type SeasonalCrestId = 'none' | 'senapati' | 'maharaja' | 'chakravartin'

export type CosmeticCategory =
  | 'board_theme'
  | 'stick_skin'
  | 'piece_set'
  | 'flourish'
  | 'sound_pack'
  | 'avatar_frame'

export interface EquippedLoadout {
  boardTheme: BoardThemeId
  stickSkin: StickSkinId
  pieceSet: PieceSetId
  flourish: FlourishId
  soundPack: SoundPackId
  avatarFrame: string
}

export const DEFAULT_EQUIPPED_LOADOUT: EquippedLoadout = {
  boardTheme: 'classic_sandstone',
  stickSkin: 'carved_ivory',
  pieceSet: 'traditional_carved',
  flourish: 'classic',
  soundPack: 'classic',
  avatarFrame: 'none',
}

export interface CatalogItem {
  id: string
  category: CosmeticCategory
  bundleCategories?: CosmeticCategory[]
  name: string
  description: string
  priceInrPaise: number
  priceUsdcMicro: number
  isDefault: boolean
  isActive: boolean
}

export const ATELIER_CATALOG: CatalogItem[] = [
  {
    id: 'classic_sandstone',
    category: 'board_theme',
    name: 'Classic Sandstone',
    description: 'Warm Sandstone & Terracotta squares with carved teak border.',
    priceInrPaise: 0,
    priceUsdcMicro: 0,
    isDefault: true,
    isActive: true,
  },
  {
    id: 'obsidian_brass',
    category: 'board_theme',
    name: 'Obsidian & Brushed Brass',
    description: 'Honed volcanic basalt squares framed in antique temple brass.',
    priceInrPaise: 14900,
    priceUsdcMicro: 2000000,
    isDefault: false,
    isActive: true,
  },
  {
    id: 'sumi_ink_paper',
    category: 'board_theme',
    name: 'Raw Cotton Paper & Sumi Ink',
    description: 'Handmade cotton rag squares paired with weathered sumi-ink mineral wash.',
    priceInrPaise: 14900,
    priceUsdcMicro: 2000000,
    isDefault: false,
    isActive: true,
  },
  {
    id: 'rosewood_ivory',
    category: 'board_theme',
    name: 'Malabar Rosewood & Ivory',
    description: 'Deep oiled Malabar rosewood inlaid with warm aged ivory.',
    priceInrPaise: 19900,
    priceUsdcMicro: 2500000,
    isDefault: false,
    isActive: true,
  },
  {
    id: 'carved_ivory',
    category: 'stick_skin',
    name: 'Carved Ivory Pashaka',
    description: 'Hand-Carved Ivory Pashaka with Sindoor inlay and ebony pips.',
    priceInrPaise: 0,
    priceUsdcMicro: 0,
    isDefault: true,
    isActive: true,
  },
  {
    id: 'brushed_brass',
    category: 'stick_skin',
    name: 'Engraved Temple Brass',
    description: 'Cast temple brass oblong Pashaka stick with deep engraved pips.',
    priceInrPaise: 9900,
    priceUsdcMicro: 1250000,
    isDefault: false,
    isActive: true,
  },
  {
    id: 'gold_rosewood',
    category: 'stick_skin',
    name: 'Gold-Inlaid Rosewood',
    description: 'Burnished Malabar rosewood stick with 24k gold-leaf pip inlays.',
    priceInrPaise: 12900,
    priceUsdcMicro: 1500000,
    isDefault: false,
    isActive: true,
  },
  {
    id: 'traditional_carved',
    category: 'piece_set',
    name: 'Traditional Carved',
    description: 'Classical Tithitattva Woodblock Silhouettes on mineral pigment plinths.',
    priceInrPaise: 0,
    priceUsdcMicro: 0,
    isDefault: true,
    isActive: true,
  },
  {
    id: 'minimal_war_room',
    category: 'piece_set',
    name: 'Tactical War-Room Geometry',
    description: 'Crisp geometric command tokens for high-speed tournament reading.',
    priceInrPaise: 19900,
    priceUsdcMicro: 2500000,
    isDefault: false,
    isActive: true,
  },
  {
    id: 'gilded_royal',
    category: 'piece_set',
    name: 'Matte Obsidian & Gold-Leaf Filigree',
    description: 'Gold-leaf Chhatri silhouettes set into deep matte obsidian seat plinths.',
    priceInrPaise: 24900,
    priceUsdcMicro: 3000000,
    isDefault: false,
    isActive: true,
  },
  {
    id: 'ganga_terracotta',
    category: 'piece_set',
    name: 'Sun-Baked Clay & Chiseled Relief',
    description: 'Artisanal sun-baked Ganga terracotta tokens with chiseled ochre relief.',
    priceInrPaise: 19900,
    priceUsdcMicro: 2500000,
    isDefault: false,
    isActive: true,
  },
  {
    id: 'classic',
    category: 'flourish',
    bundleCategories: ['flourish', 'sound_pack'],
    name: 'Classic Capture & Ivory Clack',
    description: 'Standard Capture Ring paired with sandalwood and bone-stick acoustics.',
    priceInrPaise: 0,
    priceUsdcMicro: 0,
    isDefault: true,
    isActive: true,
  },
  {
    id: 'vrihannauka_wave',
    category: 'flourish',
    bundleCategories: ['flourish', 'sound_pack'],
    name: 'Ganga Ripple & Conch Chime',
    description: 'Luminous Ganga ripple wave for Vrihannauka & Sinhasana + temple shankha chime.',
    priceInrPaise: 9900,
    priceUsdcMicro: 1250000,
    isDefault: false,
    isActive: true,
  },
]

export function getCatalogItem(id: string): CatalogItem | undefined {
  return ATELIER_CATALOG.find((item) => item.id === id)
}

export function applyCosmeticToLoadout(
  loadout: EquippedLoadout,
  item: CatalogItem,
): EquippedLoadout {
  const cats = item.bundleCategories ?? [item.category]
  const next = { ...loadout }
  for (const cat of cats) {
    if (cat === 'board_theme') next.boardTheme = item.id as BoardThemeId
    else if (cat === 'stick_skin') next.stickSkin = item.id as StickSkinId
    else if (cat === 'piece_set') next.pieceSet = item.id as PieceSetId
    else if (cat === 'flourish') next.flourish = item.id as FlourishId
    else if (cat === 'sound_pack') next.soundPack = item.id as SoundPackId
    else if (cat === 'avatar_frame') next.avatarFrame = item.id
  }
  return next
}

// Mineral pigment palette: Sindoor, Neel, Haldi, Mehendi
export const PLAYER_COLORS: Record<PlayerColor, string> = {
  red: SEAT_PIGMENTS.red.primary,
  blue: SEAT_PIGMENTS.blue.primary,
  yellow: SEAT_PIGMENTS.yellow.primary,
  green: SEAT_PIGMENTS.green.primary,
}

export const PLAYER_LABELS: Record<PlayerColor, string> = {
  red: 'Red',
  blue: 'Blue',
  yellow: 'Yellow',
  green: 'Green',
}

export interface PieceTokenVisuals {
  artSetId: ArtPieceSetId
  bodyFill: string
  extrusionFill: string
  outlineStroke: string
  detailStroke: string
  pedestalRimFill: string
  pedestalDeckFill: string
  pedestalBorder: string
}

const TERRACOTTA_CLAY_SEATS: Record<PlayerColor, string> = {
  red: '#B85A3A',    // Sun-baked Sindoor clay
  blue: '#6D6B75',   // Kiln-fired river slate clay
  yellow: '#C18034', // Ochre desert clay
  green: '#6A764A',  // Olive moss terracotta
}

export function resolvePieceTokenVisuals(
  pieceSet: PieceSetId,
  seat: PlayerColor,
): PieceTokenVisuals {
  const base = SEAT_PIGMENTS[seat]
  if (pieceSet === 'minimal_war_room') {
    return {
      artSetId: 'minimal_war_room',
      bodyFill: base.primary,
      extrusionFill: base.rim,
      outlineStroke: '#111827',
      detailStroke: '#F4F4F5',
      pedestalRimFill: base.rim,
      pedestalDeckFill: base.rim,
      pedestalBorder: 'rgba(244, 244, 245, 0.65)',
    }
  }
  if (pieceSet === 'gilded_royal') {
    return {
      artSetId: 'traditional_carved',
      bodyFill: '#1E1D1B',
      extrusionFill: base.rim,
      outlineStroke: PIECE_PALETTE.goldLeaf,
      detailStroke: PIECE_PALETTE.goldLeaf,
      pedestalRimFill: base.rim,
      pedestalDeckFill: base.primary,
      pedestalBorder: 'rgba(229, 193, 88, 0.85)',
    }
  }
  if (pieceSet === 'ganga_terracotta') {
    return {
      artSetId: 'traditional_carved',
      bodyFill: TERRACOTTA_CLAY_SEATS[seat],
      extrusionFill: '#5F2B19',
      outlineStroke: '#1A110C',
      detailStroke: PIECE_PALETTE.warmBone,
      pedestalRimFill: base.rim,
      pedestalDeckFill: base.rim,
      pedestalBorder: 'rgba(250, 240, 220, 0.72)',
    }
  }
  return {
    artSetId: 'traditional_carved',
    bodyFill: base.primary,
    extrusionFill: base.rim,
    outlineStroke: PIECE_PALETTE.darkOutline,
    detailStroke: PIECE_PALETTE.ivoryGlyph,
    pedestalRimFill: base.rim,
    pedestalDeckFill: base.rim,
    pedestalBorder: 'rgba(250, 246, 238, 0.65)',
  }
}

export interface BoardThemePalette {
  light: string
  dark: string
  border: string
  throneStroke: string
  grainStyle: 'sandstone' | 'brushed_metal' | 'cotton_paper' | 'rosewood'
  grainColor: string
  grainOpacity: number
}

export const BOARD_THEME_PALETTES: Record<BoardThemeId, BoardThemePalette> = {
  classic_sandstone: {
    light: '#EDE2CC',
    dark: '#BFA882',
    border: '#2D231B',
    throneStroke: '#E38B1D',
    grainStyle: 'sandstone',
    grainColor: '#2D231B',
    grainOpacity: 0.06,
  },
  obsidian_brass: {
    light: '#2A2B30',
    dark: '#18191D',
    border: '#B8893A',
    throneStroke: '#E2B45A',
    grainStyle: 'brushed_metal',
    grainColor: '#D4AF37',
    grainOpacity: 0.09,
  },
  sumi_ink_paper: {
    light: '#EFECE6',
    dark: '#B5B0A6',
    border: '#2B2927',
    throneStroke: '#A33B2A',
    grainStyle: 'cotton_paper',
    grainColor: '#2B2927',
    grainOpacity: 0.07,
  },
  rosewood_ivory: {
    light: '#F4ECE1',
    dark: '#6D2E28',
    border: '#441B17',
    throneStroke: '#E0AC4F',
    grainStyle: 'rosewood',
    grainColor: '#2B0E0B',
    grainOpacity: 0.14,
  },
}

export const STICK_SKIN_PALETTES: Record<
  StickSkinId,
  { body: string; bevel: string; stroke: string; pip: string; glyph: string }
> = {
  carved_ivory: {
    body: '#F2E8D5',
    bevel: '#D8C7A8',
    stroke: '#6D5A3E',
    pip: '#231B12',
    glyph: '#4A3924',
  },
  brushed_brass: {
    body: '#CFA04E',
    bevel: '#9C7129',
    stroke: '#5C3F12',
    pip: '#1B1409',
    glyph: '#261C0D',
  },
  sandstone: {
    body: '#D4B894',
    bevel: '#B39069',
    stroke: '#634A32',
    pip: '#2D1E12',
    glyph: '#3A2819',
  },
  gold_rosewood: {
    body: '#5D231E',
    bevel: '#3B1410',
    stroke: '#D9A74A',
    pip: '#F5D07B',
    glyph: '#F5D07B',
  },
}

export const FLOURISH_PALETTES: Record<
  FlourishId,
  { primaryRing: string; secondaryRing: string }
> = {
  classic: {
    primaryRing: 'rgba(46, 179, 116, 0.84)',
    secondaryRing: 'rgba(247, 199, 68, 0.65)',
  },
  vrihannauka_wave: {
    primaryRing: 'rgba(46, 179, 116, 0.94)',
    secondaryRing: 'rgba(247, 199, 68, 0.88)',
  },
}

