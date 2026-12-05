import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Circle, Group, Layer, Line, Rect, Ring, Shape, Stage, Text } from 'react-konva'
import Konva from 'konva'
import {
  BOARD_SIZE,
  THRONE_SQUARES,
  getLegalMovesFromSquare,
  getPieceTypeForDieFace,
  isSquareAttackedByHostile,
  positionsEqual,
  toSquareName,
  type Board,
  type CandidateMove,
  type GameState,
  type Piece,
  type PlayerColor,
  type Position,
} from '@pasa/engine'
import {
  BOARD_THEME_PALETTES,
  FLOURISH_PALETTES,
  PLAYER_COLORS,
  type BoardThemeId,
  type FlourishId,
  type PieceSetId,
} from '../utils/cosmetics'
import { SEAT_PIGMENTS } from '../utils/pieceArt'
import { deriveFloatingPopupForMove, type FloatingScorePopup } from '../utils/boardEffects'
import {
  getCornerSeatMapping,
  pointerToBoardCoords,
  rotatePawnAngleDeg,
  toDisplayCoords,
  type RotationSteps,
} from '../utils/boardRotation'
import { ParticlePool, prefersReducedMotion } from '../utils/particlePool'
import {
  registerKonvaMemorySnapshot,
  unregisterKonvaMemorySnapshot,
} from '../utils/miniatureRenderer'
import type { SeatParticipant } from '../../workers/game-server/src/roomCore'
import { PieceToken } from './PieceToken'
import {
  playAutoPromoteSound,
  playCaptureSound,
  playMoveSound,
  playRajaCaptureSound,
  playSinhasanaSound,
  playVrihannaukaSound,
} from '../utils/sound'

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

function posKey(p: Position): string {
  return `${p.row},${p.col}`
}

interface BoardProps {
  gameState: GameState
  boardOverride?: Board | null
  mySeat: PlayerColor | null
  participants?: Record<PlayerColor, SeatParticipant> | null
  boardTheme: BoardThemeId
  pieceSet?: PieceSetId
  flourish?: FlourishId
  rotationSteps?: RotationSteps
  maxSize?: number
  selectedSquare: Position | null
  onSelectSquare: (pos: Position | null) => void
  onCommitMove: (from: Position, to: Position) => void
}

export default function Board({
  gameState,
  boardOverride,
  mySeat,
  participants,
  boardTheme,
  pieceSet = 'traditional_carved',
  flourish = 'classic',
  rotationSteps = 0,
  maxSize = 640,
  selectedSquare,
  onSelectSquare,
  onCommitMove,
}: BoardProps) {
  const boardInstanceId = useId()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<Konva.Stage | null>(null)
  const plinthLayerRef = useRef<Konva.Layer | null>(null)
  const miniatureLayerRef = useRef<Konva.Layer | null>(null)
  const fxLayerRef = useRef<Konva.Layer | null>(null)
  const vrihRingRef = useRef<Konva.Ring | null>(null)
  const secondaryRingRef = useRef<Konva.Ring | null>(null)
  const popupGroupRef = useRef<Konva.Group | null>(null)
  const particlePoolRef = useRef<ParticlePool>(new ParticlePool())
  const animRef = useRef<Konva.Animation | null>(null)

  const [boardSize, setBoardSize] = useState(Math.min(540, maxSize))
  const [activePopup, setActivePopup] = useState<FloatingScorePopup | null>(null)
  const prevMoveCountRef = useRef(0)

  const activeBoard = boardOverride ?? gameState.board
  const isReplay = Boolean(boardOverride)
  const isInteractiveTurn =
    !isReplay &&
    gameState.phase === 'playing' &&
    mySeat === gameState.currentTurn &&
    (gameState.ruleEngine === 'sabha_diceless' || gameState.currentRoll !== null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const side = Math.max(240, Math.min(el.clientWidth - 16, maxSize))
      setBoardSize(side)
    }
    const ro = new ResizeObserver(update)
    update()
    ro.observe(el)
    return () => ro.disconnect()
  }, [maxSize])

  const gridMargin = Math.max(8, Math.round(boardSize * 0.028))
  const gridSize = boardSize - gridMargin * 2
  const sq = gridSize / BOARD_SIZE

  const palette = BOARD_THEME_PALETTES[boardTheme]
  const cornerMapping = useMemo(() => getCornerSeatMapping(rotationSteps), [rotationSteps])
  const lastMove = gameState.moves[gameState.moves.length - 1] ?? null

  // Layer 1: Cache carved surround plinth & corner bastions on dimension/theme/orientation change
  // Layer 3: Configure high-quality downscaling + report Konva backing-store memory
  useLayoutEffect(() => {
    const pixelRatio = typeof window !== 'undefined' ? Math.min(Math.max(1, window.devicePixelRatio || 1), 2) : 2
    Konva.pixelRatio = pixelRatio

    const plinthLayer = plinthLayerRef.current
    if (plinthLayer) {
      plinthLayer.clearCache()
      plinthLayer.cache({ pixelRatio })
    }

    const minLayer = miniatureLayerRef.current
    const minCtx = minLayer?.getCanvas()?.getContext() as
      | (CanvasRenderingContext2D & { _context?: CanvasRenderingContext2D })
      | undefined
    const nativeCtx = minCtx?._context ?? minCtx
    if (nativeCtx) {
      nativeCtx.imageSmoothingEnabled = true
      nativeCtx.imageSmoothingQuality = 'high'
    }

    const stage = stageRef.current
    if (stage) {
      const layers = stage.getLayers()
      let backingStoreBytes = 0
      let cachedNodeBytes = 0
      for (const layer of layers) {
        const layerCanvas = layer.getCanvas?.()?._canvas
        if (layerCanvas) {
          backingStoreBytes += layerCanvas.width * layerCanvas.height * 4
        }
        const nodeWithCache = layer as unknown as {
          _getCanvasCache?: () => {
            scene?: { _canvas?: HTMLCanvasElement }
            filter?: { _canvas?: HTMLCanvasElement }
            hit?: { _canvas?: HTMLCanvasElement }
          } | null
          _canvasCache?: {
            scene?: { _canvas?: HTMLCanvasElement }
            filter?: { _canvas?: HTMLCanvasElement }
            hit?: { _canvas?: HTMLCanvasElement }
          } | null
        }
        const canvasCache = nodeWithCache._getCanvasCache?.() ?? nodeWithCache._canvasCache
        const cachedScene = canvasCache?.scene?._canvas
        if (cachedScene) {
          cachedNodeBytes += cachedScene.width * cachedScene.height * 4
        }
        const cachedHit = canvasCache?.hit?._canvas
        if (cachedHit) {
          cachedNodeBytes += cachedHit.width * cachedHit.height * 4
        }
      }
      registerKonvaMemorySnapshot({
        id: `board:${boardInstanceId}`,
        layerCount: layers.length,
        backingStoreBytes,
        cachedNodeBytes,
      })
    }
  }, [boardInstanceId, boardSize, boardTheme, pieceSet, rotationSteps])

  useEffect(() => {
    return () => {
      unregisterKonvaMemorySnapshot(`board:${boardInstanceId}`)
    }
  }, [boardInstanceId])

  // Layer 4: Pooled particle animation loop (runs only while particles are active)
  const ensureParticleAnimation = useCallback(() => {
    const fxLayer = fxLayerRef.current
    if (!fxLayer || prefersReducedMotion()) return
    if (animRef.current) {
      if (!animRef.current.isRunning()) animRef.current.start()
      return
    }
    const anim = new Konva.Animation((frame) => {
      const dt = Math.min(0.05, (frame?.timeDiff ?? 16) / 1000)
      const active = particlePoolRef.current.step(dt)
      if (!active) {
        anim.stop()
      }
    }, fxLayer)
    animRef.current = anim
    anim.start()
  }, [])

  useEffect(() => {
    return () => {
      animRef.current?.stop()
      animRef.current = null
      particlePoolRef.current.clear()
    }
  }, [])

  useLayoutEffect(() => {
    if (isReplay) return
    if (gameState.moves.length <= prevMoveCountRef.current) {
      prevMoveCountRef.current = gameState.moves.length
      return
    }
    prevMoveCountRef.current = gameState.moves.length
    if (!lastMove?.from || !lastMove.to || !lastMove.pieceId || !stageRef.current) return

    const reducedMotion = prefersReducedMotion()
    const fromDisp = toDisplayCoords(lastMove.from, rotationSteps)
    const toDisp = toDisplayCoords(lastMove.to, rotationSteps)
    const node = stageRef.current.findOne(`#${lastMove.pieceId}`)
    if (node) {
      if (reducedMotion) {
        node.position({
          x: toDisp.displayCol * sq,
          y: toDisp.displayRow * sq,
        })
      } else {
        node.position({
          x: fromDisp.displayCol * sq,
          y: fromDisp.displayRow * sq,
        })
        node.to({
          x: toDisp.displayCol * sq,
          y: toDisp.displayRow * sq,
          duration: 0.2,
          easing: Konva.Easings.BackEaseOut,
        })
      }
    }

    const popup = deriveFloatingPopupForMove(lastMove)
    if (popup) {
      setActivePopup(popup)
    }

    const isImpact =
      Boolean(lastMove.capturedPieceType) ||
      (lastMove.vrihannaukaCaptures ?? 0) > 0 ||
      (lastMove.sinhasanaBonusPts ?? 0) > 0

    if (isImpact) {
      const cx = toDisp.displayCol * sq + sq / 2
      const cy = toDisp.displayRow * sq + sq / 2

      if ((lastMove.vrihannaukaCaptures ?? 0) > 0) {
        playVrihannaukaSound()
      }

      if (!reducedMotion) {
        if (vrihRingRef.current) {
          vrihRingRef.current.position({ x: cx, y: cy })
          vrihRingRef.current.scale({ x: 0.45, y: 0.45 })
          vrihRingRef.current.opacity(0.95)
          vrihRingRef.current.to({
            scaleX: flourish === 'vrihannauka_wave' ? 2.7 : 2.05,
            scaleY: flourish === 'vrihannauka_wave' ? 2.7 : 2.05,
            opacity: 0,
            duration: flourish === 'vrihannauka_wave' ? 0.56 : 0.4,
            easing: Konva.Easings.EaseOut,
          })
        }

        if (
          secondaryRingRef.current &&
          (flourish === 'vrihannauka_wave' || lastMove.capturedPieceType === 'raja')
        ) {
          secondaryRingRef.current.position({ x: cx, y: cy })
          secondaryRingRef.current.scale({ x: 0.35, y: 0.35 })
          secondaryRingRef.current.opacity(0.9)
          secondaryRingRef.current.to({
            scaleX: 2.0,
            scaleY: 2.0,
            opacity: 0,
            duration: 0.44,
            easing: Konva.Easings.EaseOut,
          })
        }

        const burstColors =
          lastMove.capturedPieceType === 'raja'
            ? ['#F7C744', '#E04842', '#FFF2BD']
            : (lastMove.vrihannaukaCaptures ?? 0) > 0
              ? ['#2EB374', '#F7C744', '#A7F3D0']
              : (lastMove.sinhasanaBonusPts ?? 0) > 0
                ? ['#F7C744', '#FFE073', '#E38B1D']
                : [SEAT_PIGMENTS[lastMove.seat].highlight, '#F7C744', '#FFF9EE']

        particlePoolRef.current.emitBurst({
          x: cx,
          y: cy,
          count: lastMove.capturedPieceType === 'raja' ? 20 : 12,
          colors: burstColors,
          speedMin: sq * 0.85,
          speedMax: sq * 2.1,
          lifeSec: lastMove.capturedPieceType === 'raja' ? 0.62 : 0.42,
        })
        ensureParticleAnimation()
      }
    } else if ((lastMove.autoPromotedCount ?? 0) > 0) {
      playAutoPromoteSound()
    }
  }, [
    ensureParticleAnimation,
    flourish,
    gameState.moves.length,
    isReplay,
    lastMove,
    rotationSteps,
    sq,
  ])

  useEffect(() => {
    if (!activePopup) return
    const timer = window.setTimeout(() => setActivePopup(null), 1100)
    if (popupGroupRef.current) {
      const disp = toDisplayCoords({ row: activePopup.row, col: activePopup.col }, rotationSteps)
      const startX = Math.max(46, Math.min(gridSize - 46, disp.displayCol * sq + sq / 2))
      const startY = Math.max(24, disp.displayRow * sq + sq * 0.16)
      popupGroupRef.current.position({ x: startX, y: startY })
      popupGroupRef.current.opacity(1)
      if (!prefersReducedMotion()) {
        popupGroupRef.current.scale({ x: 0.82, y: 0.82 })
        popupGroupRef.current.to({
          y: Math.max(8, startY - sq * 0.52),
          scaleX: 1,
          scaleY: 1,
          opacity: 0,
          duration: 1.0,
          easing: Konva.Easings.EaseOut,
        })
      }
    }
    return () => window.clearTimeout(timer)
  }, [activePopup, gridSize, rotationSteps, sq])

  const legalMovesForSelected = useMemo<CandidateMove[]>(() => {
    if (!isInteractiveTurn || !selectedSquare) return []
    return getLegalMovesFromSquare(gameState, selectedSquare)
  }, [gameState, isInteractiveTurn, selectedSquare])

  const legalMap = useMemo(() => {
    const m = new Map<string, CandidateMove>()
    for (const move of legalMovesForSelected) {
      m.set(posKey(move.to), move)
    }
    return m
  }, [legalMovesForSelected])

  const handleSquareTap = useCallback(
    (pos: Position) => {
      if (!isInteractiveTurn) return
      const chosenMove = legalMap.get(posKey(pos))
      if (chosenMove) {
        if (chosenMove.captured?.type === 'raja') {
          playRajaCaptureSound()
        } else if (chosenMove.sinhasanaThroneOwner) {
          playSinhasanaSound()
        } else if (chosenMove.captured) {
          playCaptureSound()
        } else {
          playMoveSound()
        }
        onCommitMove(chosenMove.from, chosenMove.to)
        return
      }

      const occupant = activeBoard[pos.row][pos.col]
      if (occupant && occupant.controlledBy === mySeat) {
        if (positionsEqual(selectedSquare, pos)) {
          onSelectSquare(null)
        } else {
          onSelectSquare(pos)
        }
      } else {
        onSelectSquare(null)
      }
    },
    [
      activeBoard,
      isInteractiveTurn,
      legalMap,
      mySeat,
      onCommitMove,
      onSelectSquare,
      selectedSquare,
    ],
  )

  // Authoritative Stage/Grid Coordinate Hit-Testing (Amendment 4)
  const handleAuthoritativeGridPointer = useCallback(() => {
    const stage = stageRef.current
    if (!stage) return
    const pointer = stage.getPointerPosition()
    if (!pointer) return
    const pos = pointerToBoardCoords(
      pointer.x - gridMargin,
      pointer.y - gridMargin,
      gridSize,
      rotationSteps,
    )
    if (pos) {
      handleSquareTap(pos)
    }
  }, [gridMargin, gridSize, handleSquareTap, rotationSteps])

  const rolledPieceType =
    !isReplay &&
    gameState.phase === 'playing' &&
    gameState.ruleEngine === 'classic_dice' &&
    gameState.currentRoll !== null
      ? getPieceTypeForDieFace(gameState.currentRoll)
      : null

  const pieces: Array<{
    piece: Piece
    row: number
    col: number
    isMovable: boolean
    isDimmed: boolean
    isThreatened: boolean
  }> = []

  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const p = activeBoard[row][col]
      if (!p) continue
      const isMine = p.controlledBy === gameState.currentTurn
      let isMovable = false
      let isDimmed = false

      if (rolledPieceType !== null && isMine) {
        const matchesRoll = !p.isDormant && (p.type === rolledPieceType || p.type === 'raja')
        if (matchesRoll && getLegalMovesFromSquare(gameState, { row, col }).length > 0) {
          isMovable = true
        } else {
          isDimmed = true
        }
      } else if (gameState.ruleEngine === 'sabha_diceless' && isInteractiveTurn && isMine) {
        if (!p.isDormant && getLegalMovesFromSquare(gameState, { row, col }).length > 0) {
          isMovable = true
        }
      }

      const isThreatened =
        !isReplay &&
        p.type === 'raja' &&
        isSquareAttackedByHostile(activeBoard, { row, col }, p.controlledBy, gameState.queueType)

      pieces.push({ piece: p, row, col, isMovable, isDimmed, isThreatened })
    }
  }

  const bastionLen = Math.max(18, Math.round(gridSize * 0.14))

  return (
    <div
      ref={containerRef}
      data-testid="pasa-board-canvas"
      data-rotation={rotationSteps}
      data-grid-margin={gridMargin}
      className="relative flex aspect-square w-full items-center justify-center rounded-2xl border-2 border-[#16100C] bg-gradient-to-b from-[#3A2D23] via-[#2B2119] to-[#1D1510] p-2 shadow-[inset_0_2px_0_rgba(255,232,188,0.22),0_7px_0_#110C09,0_18px_36px_rgba(0,0,0,0.62)]"
      style={{ maxWidth: maxSize }}
    >
      <div className="overflow-hidden rounded-lg border-2 border-[#D4A44A]/45 shadow-[inset_0_2px_8px_rgba(0,0,0,0.45)]">
        <Stage ref={stageRef} width={boardSize} height={boardSize}>
          {/* LAYER 1 (Static Cached Plinth & Corner Bastions, listening=false) */}
          <Layer ref={plinthLayerRef} listening={false}>
            <Rect
              x={0}
              y={0}
              width={boardSize}
              height={boardSize}
              fill={palette.border}
              listening={false}
            />
            <Rect
              x={1.5}
              y={1.5}
              width={boardSize - 3}
              height={boardSize - 3}
              stroke="rgba(255, 232, 188, 0.22)"
              strokeWidth={1.5}
              cornerRadius={4}
              listening={false}
            />
            {/* Rotated 4-Seat Corner Bastion Inlays */}
            <Line
              points={[2, bastionLen, 2, 2, bastionLen, 2]}
              stroke={PLAYER_COLORS[cornerMapping.topLeft]}
              strokeWidth={3.2}
              lineCap="round"
              listening={false}
            />
            <Line
              points={[boardSize - bastionLen, 2, boardSize - 2, 2, boardSize - 2, bastionLen]}
              stroke={PLAYER_COLORS[cornerMapping.topRight]}
              strokeWidth={3.2}
              lineCap="round"
              listening={false}
            />
            <Line
              points={[2, boardSize - bastionLen, 2, boardSize - 2, bastionLen, boardSize - 2]}
              stroke={PLAYER_COLORS[cornerMapping.bottomLeft]}
              strokeWidth={3.2}
              lineCap="round"
              listening={false}
            />
            <Line
              points={[
                boardSize - bastionLen,
                boardSize - 2,
                boardSize - 2,
                boardSize - 2,
                boardSize - 2,
                boardSize - bastionLen,
              ]}
              stroke={PLAYER_COLORS[cornerMapping.bottomRight]}
              strokeWidth={3.2}
              lineCap="round"
              listening={false}
            />
            {/* Corner Brass Studs */}
            <Circle x={gridMargin * 0.5} y={gridMargin * 0.5} radius={2.2} fill="#DF9D38" listening={false} />
            <Circle x={boardSize - gridMargin * 0.5} y={gridMargin * 0.5} radius={2.2} fill="#DF9D38" listening={false} />
            <Circle x={gridMargin * 0.5} y={boardSize - gridMargin * 0.5} radius={2.2} fill="#DF9D38" listening={false} />
            <Circle x={boardSize - gridMargin * 0.5} y={boardSize - gridMargin * 0.5} radius={2.2} fill="#DF9D38" listening={false} />
          </Layer>

          {/* LAYER 2 (Authoritative 8x8 Ashtapada Grid & Non-Interactive Overlays) */}
          <Layer>
            <Group x={gridMargin} y={gridMargin}>
              {/* Visual squares & non-interactive overlays */}
              {Array.from({ length: BOARD_SIZE }).map((_, row) =>
                Array.from({ length: BOARD_SIZE }).map((__, col) => {
                  const pos = { row, col }
                  const { displayRow, displayCol } = toDisplayCoords(pos, rotationSteps)
                  const x = displayCol * sq
                  const y = displayRow * sq
                  const isLight = (row + col) % 2 === 0
                  const isSelected = positionsEqual(selectedSquare, pos)
                  const legal = legalMap.get(posKey(pos))
                  const isLastFrom = lastMove?.from ? positionsEqual(lastMove.from, pos) : false
                  const isLastTo = lastMove?.to ? positionsEqual(lastMove.to, pos) : false

                  const throneOwner = (['red', 'blue', 'yellow', 'green'] as PlayerColor[]).find((c) =>
                    positionsEqual(THRONE_SQUARES[c], pos),
                  )
                  const throneClaimedBy = throneOwner ? gameState.sinhasanaClaims[throneOwner] : undefined
                  const isClaimableThrone =
                    Boolean(throneOwner) &&
                    !throneClaimedBy &&
                    throneOwner !== undefined &&
                    gameState.players[throneOwner].isEliminated

                  const bottomLabel =
                    displayRow === BOARD_SIZE - 1
                      ? rotationSteps % 2 === 0
                        ? FILES[col]
                        : String(row + 1)
                      : null
                  const leftLabel =
                    displayCol === 0
                      ? rotationSteps % 2 === 0
                        ? String(row + 1)
                        : FILES[col]
                      : null

                  const squareId = toSquareName(pos)
                  const cornerMark = Math.max(5, sq * 0.14)
                  const throneStrokeColor = throneClaimedBy
                    ? PLAYER_COLORS[throneClaimedBy]
                    : isClaimableThrone
                      ? '#F7C744'
                      : throneOwner
                        ? PLAYER_COLORS[throneOwner]
                        : palette.throneStroke

                  return (
                    <Group key={`sq-${squareId}`} id={`sq-${squareId}`} name={squareId} listening={false}>
                      <Rect
                        x={x}
                        y={y}
                        width={sq}
                        height={sq}
                        fill={isLight ? palette.light : palette.dark}
                        listening={false}
                      />

                      <Line
                        points={[x + 0.5, y + sq - 0.5, x + 0.5, y + 0.5, x + sq - 0.5, y + 0.5]}
                        stroke={isLight ? 'rgba(255,253,245,0.46)' : 'rgba(255,248,232,0.18)'}
                        strokeWidth={1}
                        listening={false}
                      />
                      <Line
                        points={[x + sq - 0.5, y + 0.5, x + sq - 0.5, y + sq - 0.5, x + 0.5, y + sq - 0.5]}
                        stroke="rgba(22, 16, 12, 0.22)"
                        strokeWidth={1}
                        listening={false}
                      />

                      {palette.grainStyle === 'brushed_metal' ? (
                        <Group listening={false} opacity={palette.grainOpacity}>
                          <Line points={[x + 4, y + sq * 0.25, x + sq - 4, y + sq * 0.25]} stroke={palette.grainColor} strokeWidth={0.8} listening={false} />
                          <Line points={[x + 6, y + sq * 0.75, x + sq - 6, y + sq * 0.75]} stroke={palette.grainColor} strokeWidth={0.8} listening={false} />
                        </Group>
                      ) : palette.grainStyle === 'rosewood' ? (
                        <Group listening={false} opacity={palette.grainOpacity}>
                          <Line points={[x + 3, y + sq * 0.3, x + sq * 0.45, y + sq * 0.36, x + sq - 3, y + sq * 0.28]} stroke={palette.grainColor} strokeWidth={1} tension={0.4} listening={false} />
                          <Line points={[x + 3, y + sq * 0.68, x + sq * 0.55, y + sq * 0.62, x + sq - 3, y + sq * 0.72]} stroke={palette.grainColor} strokeWidth={1} tension={0.4} listening={false} />
                        </Group>
                      ) : palette.grainStyle === 'cotton_paper' ? (
                        <Group listening={false} opacity={palette.grainOpacity}>
                          <Line points={[x + sq * 0.18, y + sq * 0.22, x + sq * 0.36, y + sq * 0.16]} stroke={palette.grainColor} strokeWidth={0.7} listening={false} />
                          <Line points={[x + sq * 0.62, y + sq * 0.82, x + sq * 0.82, y + sq * 0.76]} stroke={palette.grainColor} strokeWidth={0.7} listening={false} />
                        </Group>
                      ) : (
                        <Group listening={false} opacity={palette.grainOpacity}>
                          <Circle x={x + sq * 0.24} y={y + sq * 0.28} radius={0.85} fill={palette.grainColor} listening={false} />
                          <Circle x={x + sq * 0.76} y={y + sq * 0.72} radius={0.85} fill={palette.grainColor} listening={false} />
                        </Group>
                      )}

                      {/* Sinhasana Royal Throne Sanctum */}
                      {throneOwner ? (
                        <Group listening={false}>
                          {isClaimableThrone && (
                            <Rect
                              x={x + 2}
                              y={y + 2}
                              width={sq - 4}
                              height={sq - 4}
                              fill="rgba(247, 199, 68, 0.24)"
                              listening={false}
                            />
                          )}
                          <Rect
                            x={x + 2.5}
                            y={y + 2.5}
                            width={sq - 5}
                            height={sq - 5}
                            stroke={throneStrokeColor}
                            strokeWidth={isClaimableThrone || throneClaimedBy ? 2.4 : 1.5}
                            dash={isClaimableThrone ? [5, 3] : undefined}
                            opacity={isClaimableThrone ? 0.96 : 0.78}
                            listening={false}
                          />
                          <Circle
                            x={x + sq / 2}
                            y={y + sq / 2}
                            radius={sq * 0.22}
                            stroke={throneStrokeColor}
                            strokeWidth={1.1}
                            opacity={isClaimableThrone ? 0.82 : 0.38}
                            listening={false}
                          />
                        </Group>
                      ) : null}

                      {/* Warm Champagne Last-Move Highlight (No #6E9CCB blue) */}
                      {(isLastFrom || isLastTo) && (
                        <Rect
                          x={x + 1}
                          y={y + 1}
                          width={sq - 2}
                          height={sq - 2}
                          fill={isLastTo ? 'rgba(235, 206, 148, 0.34)' : 'rgba(218, 188, 134, 0.20)'}
                          stroke={isLastTo ? 'rgba(231, 193, 120, 0.72)' : undefined}
                          strokeWidth={isLastTo ? 1.2 : 0}
                          listening={false}
                        />
                      )}

                      {/* Legal Destination / Capture Target / Sinhasana Beacon */}
                      {legal ? (
                        legal.sinhasanaThroneOwner ? (
                          <Group listening={false}>
                            <Ring
                              x={x + sq / 2}
                              y={y + sq / 2}
                              innerRadius={sq * 0.29}
                              outerRadius={sq * 0.42}
                              fill="rgba(247, 199, 68, 0.92)"
                              listening={false}
                            />
                            <Circle
                              x={x + sq / 2}
                              y={y + sq / 2}
                              radius={sq * 0.14}
                              fill="#26B36B"
                              stroke="#1A1410"
                              strokeWidth={1.3}
                              listening={false}
                            />
                          </Group>
                        ) : legal.captured ? (
                          <Group listening={false}>
                            <Circle
                              x={x + sq / 2}
                              y={y + sq / 2}
                              radius={sq * 0.42}
                              stroke="#E04842"
                              strokeWidth={Math.max(2.6, sq * 0.065)}
                              dash={[6, 4]}
                              listening={false}
                            />
                            <Line points={[x + 4, y + 4 + cornerMark, x + 4, y + 4, x + 4 + cornerMark, y + 4]} stroke="#E04842" strokeWidth={2.2} listening={false} />
                            <Line points={[x + sq - 4 - cornerMark, y + 4, x + sq - 4, y + 4, x + sq - 4, y + 4 + cornerMark]} stroke="#E04842" strokeWidth={2.2} listening={false} />
                            <Line points={[x + 4, y + sq - 4 - cornerMark, x + 4, y + sq - 4, x + 4 + cornerMark, y + sq - 4]} stroke="#E04842" strokeWidth={2.2} listening={false} />
                            <Line points={[x + sq - 4 - cornerMark, y + sq - 4, x + sq - 4, y + sq - 4, x + sq - 4, y + sq - 4 - cornerMark]} stroke="#E04842" strokeWidth={2.2} listening={false} />
                          </Group>
                        ) : (
                          <Group listening={false}>
                            <Circle
                              x={x + sq / 2}
                              y={y + sq / 2}
                              radius={sq * 0.175}
                              fill="#26B36B"
                              stroke="#1A1410"
                              strokeWidth={1.4}
                              listening={false}
                            />
                            <Circle
                              x={x + sq / 2 - sq * 0.035}
                              y={y + sq / 2 - sq * 0.035}
                              radius={sq * 0.055}
                              fill="rgba(255, 255, 255, 0.55)"
                              listening={false}
                            />
                          </Group>
                        )
                      ) : null}

                      {/* Selected Square Outline */}
                      {isSelected && (
                        <Rect
                          x={x + 1.5}
                          y={y + 1.5}
                          width={sq - 3}
                          height={sq - 3}
                          fill="rgba(247, 199, 68, 0.26)"
                          stroke="#F7C744"
                          strokeWidth={2.6}
                          listening={false}
                        />
                      )}

                      {sq >= 38 && bottomLabel && (
                        <Text
                          x={x + sq - 10}
                          y={y + sq - 11}
                          text={bottomLabel}
                          fontSize={9}
                          fontFamily="JetBrains Mono, monospace"
                          fontStyle="bold"
                          fill={isLight ? '#2D231B' : '#FFF8EC'}
                          opacity={0.78}
                          listening={false}
                        />
                      )}
                      {sq >= 38 && leftLabel && (
                        <Text
                          x={x + 3}
                          y={y + 3}
                          text={leftLabel}
                          fontSize={9}
                          fontFamily="JetBrains Mono, monospace"
                          fontStyle="bold"
                          fill={isLight ? '#2D231B' : '#FFF8EC'}
                          opacity={0.78}
                          listening={false}
                        />
                      )}
                    </Group>
                  )
                }),
              )}

              {/* Warm Brazier Tabletop Lighting Wash (non-interactive) */}
              <Rect
                x={0}
                y={0}
                width={gridSize}
                height={gridSize}
                fillRadialGradientStartPoint={{ x: gridSize * 0.42, y: gridSize * 0.35 }}
                fillRadialGradientStartRadius={0}
                fillRadialGradientEndPoint={{ x: gridSize * 0.5, y: gridSize * 0.5 }}
                fillRadialGradientEndRadius={gridSize * 0.78}
                fillRadialGradientColorStops={[0, 'rgba(255, 245, 215, 0.08)', 0.65, 'rgba(0,0,0,0)', 1, 'rgba(18, 12, 8, 0.14)']}
                listening={false}
              />

              {/* Sole Authoritative Grid Hit-Test Surface */}
              <Rect
                x={0}
                y={0}
                width={gridSize}
                height={gridSize}
                fill="rgba(0, 0, 0, 0)"
                listening={isInteractiveTurn}
                onClick={handleAuthoritativeGridPointer}
                onTap={handleAuthoritativeGridPointer}
              />
            </Group>
          </Layer>

          {/* LAYER 3 (3D Blender Sprite Atlases & Fallback Cache, strictly listening=false) */}
          <Layer ref={miniatureLayerRef} listening={false}>
            <Group x={gridMargin} y={gridMargin} listening={false}>
              {pieces.map(({ piece, row, col, isMovable, isDimmed, isThreatened }) => {
                const { displayRow, displayCol } = toDisplayCoords({ row, col }, rotationSteps)
                const tileX = displayCol * sq
                const tileY = displayRow * sq
                const isSelected = positionsEqual(selectedSquare, { row, col })
                const controllerParticipant = participants?.[piece.controlledBy]
                const isMasked4P =
                  gameState.isRanked &&
                  gameState.queueType === '4p_rapid' &&
                  gameState.phase === 'playing' &&
                  piece.controlledBy !== mySeat
                const opponentPieceSet =
                  !isMasked4P &&
                  controllerParticipant &&
                  !controllerParticipant.isBot &&
                  controllerParticipant.loadout?.pieceSet
                    ? (controllerParticipant.loadout.pieceSet as PieceSetId)
                    : pieceSet
                const effectivePieceSet: PieceSetId =
                  piece.controlledBy === mySeat || !participants
                    ? pieceSet
                    : isMasked4P
                      ? 'traditional_carved'
                      : opponentPieceSet
                const rotatedPawnAngle = rotatePawnAngleDeg(
                  SEAT_PIGMENTS[piece.color].pawnAngleDeg,
                  rotationSteps,
                )

                return (
                  <PieceToken
                    key={piece.id}
                    id={piece.id}
                    x={tileX}
                    y={tileY}
                    tileSize={sq}
                    type={piece.type}
                    controllerColor={piece.controlledBy}
                    originColor={piece.color}
                    pieceSet={effectivePieceSet}
                    isSelected={isSelected}
                    isDormant={Boolean(piece.isDormant)}
                    isThreatened={isThreatened}
                    isMovable={isMovable}
                    isDimmed={isDimmed}
                    pawnAngleDeg={rotatedPawnAngle}
                  />
                )
              })}
            </Group>
          </Layer>

          {/* LAYER 4 (Transient Gameplay FX, Pooled Particles & Callouts, listening=false) */}
          <Layer ref={fxLayerRef} listening={false}>
            <Group x={gridMargin} y={gridMargin} listening={false}>
              <Ring
                ref={vrihRingRef}
                x={-100}
                y={-100}
                innerRadius={sq * 0.35}
                outerRadius={sq * 0.56}
                fill={FLOURISH_PALETTES[flourish].primaryRing}
                opacity={0}
                listening={false}
              />
              <Ring
                ref={secondaryRingRef}
                x={-100}
                y={-100}
                innerRadius={sq * 0.22}
                outerRadius={sq * 0.34}
                fill={FLOURISH_PALETTES[flourish].secondaryRing}
                opacity={0}
                listening={false}
              />

              {/* Zero-allocation Pooled Particle Renderer */}
              <Shape
                listening={false}
                sceneFunc={(ctx) => {
                  const pool = particlePoolRef.current.items
                  for (let i = 0; i < pool.length; i += 1) {
                    const p = pool[i]
                    if (!p.active) continue
                    const alpha = Math.max(0, Math.min(1, p.life / p.maxLife))
                    ctx.save()
                    ctx.globalAlpha = alpha
                    ctx.fillStyle = p.color
                    ctx.beginPath()
                    ctx.arc(p.x, p.y, p.radius * (0.5 + 0.5 * alpha), 0, Math.PI * 2)
                    ctx.fill()
                    ctx.restore()
                  }
                }}
              />

              {activePopup && (
                <Group ref={popupGroupRef} listening={false}>
                  <Rect
                    x={-56}
                    y={-13}
                    width={112}
                    height={24}
                    cornerRadius={8}
                    fill={
                      activePopup.tone === 'crimson'
                        ? '#D94842'
                        : activePopup.tone === 'emerald'
                          ? '#26B36B'
                          : '#F7C744'
                    }
                    stroke="#1B1511"
                    strokeWidth={2}
                    listening={false}
                  />
                  <Text
                    x={-56}
                    y={-7}
                    width={112}
                    align="center"
                    text={activePopup.text}
                    fontSize={11}
                    fontFamily="Bricolage Grotesque, Plus Jakarta Sans, sans-serif"
                    fontStyle="bold"
                    fill={activePopup.tone === 'gold' ? '#211506' : '#FFFFFF'}
                    listening={false}
                  />
                </Group>
              )}
            </Group>
          </Layer>
        </Stage>
      </div>
    </div>
  )
}
