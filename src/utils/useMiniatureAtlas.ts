import { useEffect, useState } from 'react'
import type { PieceType, PlayerColor } from '@pasa/engine'
import type { PieceSetId } from './cosmetics'
import { miniatureAtlas, type ReadyAtlasSprite } from './miniatureAtlas'

/**
 * Subscribes a React component (Konva PieceToken or DOM MiniaturePreview) to the
 * Blender atlas manager for a specific (finish, army, piece) tuple.
 *
 * Always resolves synchronously from the current props during render so rapid
 * finish switches never display a stale sprite from a previous finish, and
 * releases its active atlas lease cleanly on finish change or unmount.
 */
export function useMiniatureAtlasSprite(params: {
  pieceSet: PieceSetId
  controllerColor: PlayerColor
  type: PieceType
  mode?: 'always' | 'if-cached' | 'never'
}): ReadyAtlasSprite | null {
  const { pieceSet, controllerColor, type, mode = 'always' } = params
  const [, setVersion] = useState(0)

  useEffect(() => {
    if (mode === 'never') return undefined

    let active = true
    const unsubscribe = miniatureAtlas.subscribe(() => {
      if (active) {
        setVersion((v) => (v + 1) % 1_000_000)
      }
    })

    const release =
      mode === 'always' ? miniatureAtlas.acquireLease(pieceSet, controllerColor) : undefined

    return () => {
      active = false
      release?.()
      unsubscribe()
    }
  }, [controllerColor, mode, pieceSet])

  if (mode === 'never') return null
  return miniatureAtlas.getReadySprite(pieceSet, controllerColor, type)
}
