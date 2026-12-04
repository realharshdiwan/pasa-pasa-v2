import { useEffect, useMemo, useState } from 'react'
import type { PieceType, PlayerColor } from '@pasa/engine'
import type { PieceSetId } from '../utils/cosmetics'
import {
  getMiniatureDataUrlWithSource,
  projectMiniatureTriangles,
  type SpriteBucketPx,
} from '../utils/miniatureRenderer'
import { useMiniatureAtlasSprite } from '../utils/useMiniatureAtlas'

interface MiniaturePreviewProps {
  type: PieceType
  controllerColor: PlayerColor
  originColor?: PlayerColor
  pieceSet?: PieceSetId
  isDormant?: boolean
  size?: number
  bucketPx?: SpriteBucketPx
  preferAtlas?: 'always' | 'if-cached' | 'never'
  className?: string
  alt?: string
}

/**
 * Shared DOM miniature preview backed by the Blender sprite atlas when available
 * and falling back cleanly to the procedural 3D triangle mesh Canvas2D / SVG
 * pipeline on load, missing assets, or headless renderers.
 */
export default function MiniaturePreview({
  type,
  controllerColor,
  originColor = controllerColor,
  pieceSet = 'traditional_carved',
  isDormant = false,
  size = 48,
  bucketPx = 96,
  preferAtlas = 'always',
  className = '',
  alt,
}: MiniaturePreviewProps) {
  const [imgFailed, setImgFailed] = useState(false)

  const atlasSprite = useMiniatureAtlasSprite({
    pieceSet,
    controllerColor,
    type,
    mode: preferAtlas,
  })

  useEffect(() => {
    setImgFailed(false)
  }, [atlasSprite, bucketPx, controllerColor, isDormant, originColor, pieceSet, type])

  const { dataUrl, source } = useMemo(() => {
    if (imgFailed) {
      return { dataUrl: null, source: 'procedural' as const }
    }
    return getMiniatureDataUrlWithSource({
      pieceSet,
      type,
      controllerColor,
      originColor,
      isDormant,
      bucketPx,
      forceProcedural: preferAtlas === 'never',
    })
  }, [
    atlasSprite,
    bucketPx,
    controllerColor,
    imgFailed,
    isDormant,
    originColor,
    pieceSet,
    preferAtlas,
    type,
  ])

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
        data-miniature-source={source}
        data-piece-set={pieceSet}
        draggable={false}
        onError={() => setImgFailed(true)}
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
      data-miniature-source="procedural"
      data-piece-set={pieceSet}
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
