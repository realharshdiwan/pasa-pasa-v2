import React, { useMemo } from 'react'
import { Circle, Ellipse, Group, Image as KonvaImage, Line } from 'react-konva'
import type { PieceType, PlayerColor } from '@pasa/engine'
import type { PieceSetId } from '../utils/cosmetics'
import { computeAspectFitRect } from '../utils/miniatureAtlas'
import { pickSpriteBucketPx, renderMiniatureCanvas } from '../utils/miniatureRenderer'
import { useMiniatureAtlasSprite } from '../utils/useMiniatureAtlas'
import { PIECE_PALETTE, SEAT_PIGMENTS } from '../utils/pieceArt'

export interface PieceTokenProps {
  id?: string
  x: number
  y: number
  tileSize: number
  type: PieceType
  controllerColor: PlayerColor
  originColor: PlayerColor
  pieceSet?: PieceSetId
  isSelected?: boolean
  isDormant?: boolean
  isThreatened?: boolean
  isMovable?: boolean
  isDimmed?: boolean
  pawnAngleDeg?: number
}

function getSubtleChevronPoints(
  pawnAngleDeg: number,
  half: number,
  tileSize: number,
  pedestalRx: number,
  pedestalRy: number,
): number[] {
  const pedestalY = tileSize * 0.805
  const wing = Math.max(2.6, tileSize * 0.044)
  const depth = Math.max(2.4, tileSize * 0.04)

  if (pawnAngleDeg === 90) {
    const tipX = half + pedestalRx + depth + 2
    const backX = tipX - depth
    return [backX, pedestalY - wing, tipX, pedestalY, backX, pedestalY + wing]
  }
  if (pawnAngleDeg === 270) {
    const tipX = half - pedestalRx - depth - 2
    const backX = tipX + depth
    return [backX, pedestalY - wing, tipX, pedestalY, backX, pedestalY + wing]
  }
  if (pawnAngleDeg === 180) {
    const tipY = Math.min(tileSize * 0.985, tileSize * 0.85 + pedestalRy + depth + 1.5)
    const backY = tipY - depth
    return [half - wing, backY, half, tipY, half + wing, backY]
  }
  const tipY = Math.max(tileSize * 0.14, tileSize * 0.22 - depth)
  const backY = tipY + depth
  return [half - wing, backY, half, tipY, half + wing, backY]
}

export const PieceToken: React.FC<PieceTokenProps> = ({
  id,
  x,
  y,
  tileSize,
  type,
  controllerColor,
  originColor,
  pieceSet = 'traditional_carved',
  isSelected = false,
  isDormant = false,
  isThreatened = false,
  isMovable = false,
  isDimmed = false,
  pawnAngleDeg,
}) => {
  const origin = SEAT_PIGMENTS[originColor]
  const resolvedPawnAngle = pawnAngleDeg ?? origin.pawnAngleDeg
  const half = tileSize / 2
  const isConquered = originColor !== controllerColor

  const atlasSprite = useMiniatureAtlasSprite({
    pieceSet,
    controllerColor,
    type,
    mode: 'always',
  })

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 2
  const bucketPx = pickSpriteBucketPx(tileSize, dpr)

  const fallbackCanvas = useMemo(() => {
    if (atlasSprite) return null
    return renderMiniatureCanvas({
      pieceSet,
      type,
      controllerColor,
      originColor,
      isDormant,
      bucketPx,
      forceProcedural: true,
    })
  }, [atlasSprite, bucketPx, controllerColor, isDormant, originColor, pieceSet, type])

  const atlasDrawRect = useMemo(() => {
    if (!atlasSprite) return null
    return computeAspectFitRect(
      atlasSprite.cell.sprite.width,
      atlasSprite.cell.sprite.height,
      tileSize,
      tileSize,
    )
  }, [atlasSprite, tileSize])

  const standeeLiftY = isSelected ? -5.5 : isMovable ? -2.2 : 0
  const pedestalY = tileSize * 0.835
  const pedestalRx = tileSize * 0.34
  const pedestalRy = tileSize * 0.108

  const chevronPoints =
    type === 'padati'
      ? getSubtleChevronPoints(resolvedPawnAngle, half, tileSize, pedestalRx, pedestalRy)
      : null

  return (
    <Group id={id} x={x} y={y} opacity={isDimmed ? 0.54 : 1} listening={false}>
      {/* Tactical state pedestal rings (strictly non-interactive) */}
      {isSelected && (
        <Ellipse
          x={half}
          y={pedestalY}
          radiusX={tileSize * 0.38}
          radiusY={tileSize * 0.135}
          stroke={PIECE_PALETTE.goldLeaf}
          strokeWidth={2.2}
          shadowColor={PIECE_PALETTE.goldLeaf}
          shadowBlur={8}
          listening={false}
        />
      )}

      {!isSelected && isMovable && !isThreatened && (
        <Ellipse
          x={half}
          y={pedestalY}
          radiusX={tileSize * 0.36}
          radiusY={tileSize * 0.12}
          stroke="rgba(247, 199, 68, 0.72)"
          strokeWidth={1.4}
          listening={false}
        />
      )}

      {isThreatened && !isDormant && (
        <Ellipse
          x={half}
          y={pedestalY}
          radiusX={tileSize * 0.385}
          radiusY={tileSize * 0.14}
          stroke={PIECE_PALETTE.threatRed}
          strokeWidth={2.2}
          dash={[5, 3]}
          listening={false}
        />
      )}

      {/* Grounded ambient contact shadow beneath pre-lit Blender miniature */}
      {atlasSprite && (
        <Ellipse
          x={half}
          y={tileSize * 0.88 + standeeLiftY * 0.25}
          radiusX={tileSize * 0.335}
          radiusY={tileSize * 0.1}
          fill="rgba(12, 9, 7, 0.36)"
          listening={false}
        />
      )}

      {/* Subtle 4-way Padati original-army march chevron */}
      {chevronPoints && (
        <Group y={standeeLiftY} opacity={0.92} listening={false}>
          <Line
            points={chevronPoints}
            stroke="rgba(18, 14, 11, 0.8)"
            strokeWidth={3}
            lineCap="round"
            lineJoin="round"
            listening={false}
          />
          <Line
            points={chevronPoints}
            stroke={origin.originRing}
            strokeWidth={1.45}
            lineCap="round"
            lineJoin="round"
            listening={false}
          />
        </Group>
      )}

      {/* Pre-lit Blender Sprite Atlas Cell (no runtime tinting) or Procedural Fallback */}
      {atlasSprite && atlasDrawRect ? (
        <KonvaImage
          name="miniature-atlas"
          image={atlasSprite.image}
          crop={atlasSprite.cell.sprite}
          x={atlasDrawRect.x}
          y={atlasDrawRect.y + standeeLiftY}
          width={atlasDrawRect.width}
          height={atlasDrawRect.height}
          listening={false}
        />
      ) : (
        fallbackCanvas && (
          <KonvaImage
            name="miniature-procedural"
            image={fallbackCanvas}
            x={0}
            y={standeeLiftY}
            width={tileSize}
            height={tileSize}
            listening={false}
          />
        )
      )}

      {/* Non-tinting origin-army collar & crest gem when piece is conquered/transferred */}
      {atlasSprite && isConquered && (
        <Group y={standeeLiftY} listening={false}>
          <Ellipse
            x={half}
            y={tileSize * 0.865}
            radiusX={tileSize * 0.348}
            radiusY={tileSize * 0.11}
            stroke="#1A1410"
            strokeWidth={Math.max(2.6, tileSize * 0.05)}
            listening={false}
          />
          <Ellipse
            x={half}
            y={tileSize * 0.865}
            radiusX={tileSize * 0.348}
            radiusY={tileSize * 0.11}
            stroke={origin.primary}
            strokeWidth={Math.max(1.4, tileSize * 0.026)}
            listening={false}
          />
          <Circle
            x={half}
            y={tileSize * 0.965}
            radius={Math.max(2.4, tileSize * 0.048)}
            fill={origin.originRing}
            stroke="#1A1410"
            strokeWidth={1.2}
            listening={false}
          />
        </Group>
      )}

      {/* Dormant brass stasis ring over plinth base */}
      {atlasSprite && isDormant && (
        <Ellipse
          x={half}
          y={tileSize * 0.855 + standeeLiftY}
          radiusX={tileSize * 0.355}
          radiusY={tileSize * 0.115}
          stroke={PIECE_PALETTE.dormantBrass}
          strokeWidth={Math.max(1.8, tileSize * 0.032)}
          dash={[Math.max(3, tileSize * 0.065), Math.max(2, tileSize * 0.04)]}
          listening={false}
        />
      )}
    </Group>
  )
}
