import React, { useMemo } from 'react';
import { Ellipse, Group, Image as KonvaImage, Line } from 'react-konva';
import type { PieceType, PlayerColor } from '@pasa/engine';
import type { PieceSetId } from '../utils/cosmetics';
import { pickSpriteBucketPx, renderMiniatureCanvas } from '../utils/miniatureRenderer';
import { PIECE_PALETTE, SEAT_PIGMENTS } from '../utils/pieceArt';

export interface PieceTokenProps {
  id?: string;
  x: number;
  y: number;
  tileSize: number;
  type: PieceType;
  controllerColor: PlayerColor;
  originColor: PlayerColor;
  pieceSet?: PieceSetId;
  isSelected?: boolean;
  isDormant?: boolean;
  isThreatened?: boolean;
  isMovable?: boolean;
  isDimmed?: boolean;
  pawnAngleDeg?: number;
}

function getSubtleChevronPoints(
  pawnAngleDeg: number,
  half: number,
  tileSize: number,
  pedestalRx: number,
  pedestalRy: number,
): number[] {
  const pedestalY = tileSize * 0.805;
  const wing = Math.max(2.6, tileSize * 0.044);
  const depth = Math.max(2.4, tileSize * 0.04);

  if (pawnAngleDeg === 90) {
    const tipX = half + pedestalRx + depth + 2;
    const backX = tipX - depth;
    return [backX, pedestalY - wing, tipX, pedestalY, backX, pedestalY + wing];
  }
  if (pawnAngleDeg === 270) {
    const tipX = half - pedestalRx - depth - 2;
    const backX = tipX + depth;
    return [backX, pedestalY - wing, tipX, pedestalY, backX, pedestalY + wing];
  }
  if (pawnAngleDeg === 180) {
    const tipY = tileSize * 0.85 + pedestalRy + depth + 1.5;
    const backY = tipY - depth;
    return [half - wing, backY, half, tipY, half + wing, backY];
  }
  const tipY = Math.max(tileSize * 0.14, tileSize * 0.22 - depth);
  const backY = tipY + depth;
  return [half - wing, backY, half, tipY, half + wing, backY];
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
  const origin = SEAT_PIGMENTS[originColor];
  const resolvedPawnAngle = pawnAngleDeg ?? origin.pawnAngleDeg;
  const half = tileSize / 2;

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 2;
  const bucketPx = pickSpriteBucketPx(tileSize, dpr);

  const spriteCanvas = useMemo(
    () =>
      renderMiniatureCanvas({
        pieceSet,
        type,
        controllerColor,
        originColor,
        isDormant,
        bucketPx,
      }),
    [bucketPx, controllerColor, isDormant, originColor, pieceSet, type],
  );

  const standeeLiftY = isSelected ? -5.5 : isMovable ? -2.2 : 0;
  const pedestalY = tileSize * 0.825;
  const pedestalRx = tileSize * 0.33;
  const pedestalRy = tileSize * 0.105;

  const chevronPoints =
    type === 'padati'
      ? getSubtleChevronPoints(resolvedPawnAngle, half, tileSize, pedestalRx, pedestalRy)
      : null;

  return (
    <Group
      id={id}
      x={x}
      y={y}
      opacity={isDimmed ? 0.54 : 1}
      listening={false}
    >
      {/* Tactical state pedestal rings (strictly non-interactive) */}
      {isSelected && (
        <Ellipse
          x={half}
          y={pedestalY}
          radiusX={tileSize * 0.375}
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
          radiusX={tileSize * 0.355}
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
          radiusX={tileSize * 0.38}
          radiusY={tileSize * 0.14}
          stroke={PIECE_PALETTE.threatRed}
          strokeWidth={2.2}
          dash={[5, 3]}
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

      {/* Cached HiDPI 3D Sculpted Miniature Sprite */}
      {spriteCanvas && (
        <KonvaImage
          image={spriteCanvas}
          x={0}
          y={standeeLiftY}
          width={tileSize}
          height={tileSize}
          listening={false}
        />
      )}
    </Group>
  );
};
