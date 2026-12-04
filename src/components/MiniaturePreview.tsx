import { useMemo } from 'react'
import type { PieceType, PlayerColor } from '@pasa/engine'
import type { PieceSetId } from '../utils/cosmetics'
import { getMiniatureDataUrl, projectMiniatureTriangles, type SpriteBucketPx } from '../utils/miniatureRenderer'

interface MiniaturePreviewProps {
  type: PieceType
  controllerColor: PlayerColor
  originColor?: PlayerColor
  pieceSet?: PieceSetId
  isDormant?: boolean
  size?: number
  bucketPx?: SpriteBucketPx
  className?: string
  alt?: string
}

/**
 * Shared DOM miniature preview rendered through the exact same 3D mesh,
 * 28-degree camera, lighting, material finish, and ownership/origin pipeline
 * as the live Konva board. Falls back cleanly to inline SVG 3D projection when
 * HTML5 Canvas2D is unavailable.
 */
export default function MiniaturePreview({
  type,
  controllerColor,
  originColor = controllerColor,
  pieceSet = 'traditional_carved',
  isDormant = false,
  size = 48,
  bucketPx = 96,
  className = '',
  alt,
}: MiniaturePreviewProps) {
  const dataUrl = useMemo(
    () =>
      getMiniatureDataUrl({
        pieceSet,
        type,
        controllerColor,
        originColor,
        isDormant,
        bucketPx,
      }),
    [bucketPx, controllerColor, isDormant, originColor, pieceSet, type],
  )

  const fallbackTriangles = useMemo(() => {
    if (dataUrl) return null
    return projectMiniatureTriangles({
      type,
      pieceSet,
      controllerColor,
      originColor,
      pixelSize: 64,
    })
  }, [controllerColor, dataUrl, originColor, pieceSet, type])

  if (dataUrl) {
    return (
      <img
        src={dataUrl}
        width={size}
        height={size}
        alt={alt ?? `${controllerColor} ${type}`}
        draggable={false}
        className={`select-none object-contain ${className}`}
      />
    )
  }

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-label={alt ?? `${controllerColor} ${type}`}
      className={`select-none ${className}`}
    >
      {fallbackTriangles?.projected.map((t, idx) => (
        <polygon
          key={idx}
          points={`${t.ax.toFixed(1)},${t.ay.toFixed(1)} ${t.bx.toFixed(1)},${t.by.toFixed(1)} ${t.cx.toFixed(1)},${t.cy.toFixed(1)}`}
          fill={t.fill}
          stroke={fallbackTriangles.outlineColor}
          strokeWidth={0.3}
        />
      ))}
    </svg>
  )
}
