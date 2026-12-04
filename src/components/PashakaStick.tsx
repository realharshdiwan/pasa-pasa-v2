import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Circle, Group, Layer, Path, Rect, Stage } from 'react-konva'
import Konva from 'konva'
import {
  PIECE_SANSKRIT_NAMES,
  getPieceTypeForDieFace,
  type DieFace,
  type PlayerColor,
  type RuleEngine,
} from '@pasa/engine'
import { PLAYER_COLORS, STICK_SKIN_PALETTES, type StickSkinId } from '../utils/cosmetics'
import { SCULPTED_TRADITIONAL_SET } from '../utils/pieceArt'
import { playDieResultSound, playPashakaClack } from '../utils/sound'
import {
  registerKonvaMemorySnapshot,
  unregisterKonvaMemorySnapshot,
} from '../utils/miniatureRenderer'
import GameButton from './game-ui/GameButton'
import SabhaTurnBanner from './SabhaTurnBanner'

const PIP_LAYOUTS: Record<DieFace, Array<[number, number]>> = {
  2: [
    [-20, 0],
    [20, 0],
  ],
  3: [
    [-24, 0],
    [0, 0],
    [24, 0],
  ],
  4: [
    [-18, -11],
    [18, -11],
    [-18, 11],
    [18, 11],
  ],
  5: [
    [-22, -11],
    [22, -11],
    [0, 0],
    [-22, 11],
    [22, 11],
  ],
}

const PARITY_FACES: Array<{
  face: DieFace
  name: string
  type: 'nauka' | 'ashva' | 'gaja' | 'padati'
}> = [
  { face: 2, name: 'Nauka', type: 'nauka' },
  { face: 3, name: 'Ashva', type: 'ashva' },
  { face: 4, name: 'Gaja', type: 'gaja' },
  { face: 5, name: 'Padati', type: 'padati' },
]

interface PashakaStickProps {
  ruleEngine: RuleEngine
  currentTurn: PlayerColor
  currentRoll: DieFace | null
  skin: StickSkinId
  isMyTurn: boolean
  isPlaying: boolean
  activePlayerName?: string
  turnTimeRatio?: number
  onRequestRoll: () => void
}

export default function PashakaStick({
  ruleEngine,
  currentTurn,
  currentRoll,
  skin,
  isMyTurn,
  isPlaying,
  activePlayerName,
  turnTimeRatio = 1,
  onRequestRoll,
}: PashakaStickProps) {
  const stickId = useId()
  const [animating, setAnimating] = useState(false)
  const [displayFace, setDisplayFace] = useState<DieFace>(currentRoll ?? 2)
  const stageRef = useRef<Konva.Stage | null>(null)
  const stickGroupRef = useRef<Konva.Group | null>(null)
  const prevRollRef = useRef<DieFace | null>(currentRoll)

  useEffect(() => {
    if (ruleEngine !== 'classic_dice') return
    if (currentRoll !== null && currentRoll !== prevRollRef.current) {
      prevRollRef.current = currentRoll
      setAnimating(true)

      const faces: DieFace[] = [2, 3, 4, 5]
      let step = 0
      const interval = window.setInterval(() => {
        step += 1
        setDisplayFace(faces[step % 4])
        playPashakaClack(step)
        if (stickGroupRef.current) {
          const squash = step % 2 === 0 ? 0.25 : 1.0
          stickGroupRef.current.to({
            scaleY: squash,
            y: 48 + (step % 2 === 0 ? -5 : 0),
            duration: 0.055,
            easing: Konva.Easings.EaseInOut,
          })
        }
        if (step >= 6) {
          window.clearInterval(interval)
          setDisplayFace(currentRoll)
          if (stickGroupRef.current) {
            stickGroupRef.current.to({
              scaleY: 1,
              y: 48,
              duration: 0.12,
              easing: Konva.Easings.BackEaseOut,
            })
          }
          playDieResultSound()
          setAnimating(false)
        }
      }, 65)

      return () => window.clearInterval(interval)
    }

    if (currentRoll === null) {
      prevRollRef.current = null
    }
  }, [currentRoll, ruleEngine])

  useLayoutEffect(() => {
    if (ruleEngine !== 'classic_dice') {
      unregisterKonvaMemorySnapshot(`pashaka:${stickId}`)
      return
    }
    const stage = stageRef.current
    if (!stage) return
    const layers = stage.getLayers()
    let backingStoreBytes = 0
    for (const layer of layers) {
      const c = layer.getCanvas()._canvas
      if (c) backingStoreBytes += c.width * c.height * 4
    }
    registerKonvaMemorySnapshot({
      id: `pashaka:${stickId}`,
      layerCount: layers.length,
      backingStoreBytes,
      cachedNodeBytes: 0,
    })
  }, [ruleEngine, stickId])

  useEffect(() => {
    return () => {
      unregisterKonvaMemorySnapshot(`pashaka:${stickId}`)
    }
  }, [stickId])

  if (ruleEngine === 'sabha_diceless') {
    return (
      <SabhaTurnBanner
        currentTurn={currentTurn}
        activePlayerName={activePlayerName}
        isMyTurn={isMyTurn}
        isPlaying={isPlaying}
        turnTimeRatio={turnTimeRatio}
      />
    )
  }

  const palette = STICK_SKIN_PALETTES[skin]
  const activeColor = PLAYER_COLORS[currentTurn]
  const canClickRoll = isPlaying && isMyTurn && currentRoll === null && !animating

  const activeFace: DieFace = currentRoll ?? displayFace
  const unlockedPiece = getPieceTypeForDieFace(activeFace)

  const stickWidth = 240
  const stickHeight = 64
  const stageWidth = 268
  const stageHeight = 96

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Carved Felt & Brass Throwing Tray */}
      <div
        className={`relative flex w-full items-center justify-center rounded-2xl border-2 bg-gradient-to-b from-[#1E1712] to-[#130E0B] p-2 shadow-[inset_0_3px_10px_rgba(0,0,0,0.72)] transition ${
          canClickRoll
            ? 'border-[#F7C744]/85 ring-2 ring-[#F7C744]/25 cursor-pointer'
            : 'border-[#3E332A]'
        }`}
        data-testid="pashaka-stick-container"
        onClick={() => {
          if (canClickRoll) onRequestRoll()
        }}
      >
        <Stage ref={stageRef} width={stageWidth} height={stageHeight}>
          <Layer>
            {/* Tray contact shadow */}
            <Rect
              x={16}
              y={23}
              width={stickWidth}
              height={stickHeight}
              cornerRadius={11}
              fill="rgba(0, 0, 0, 0.55)"
            />

            <Group
              ref={stickGroupRef}
              x={stageWidth / 2}
              y={stageHeight / 2}
              offsetX={stickWidth / 2}
              offsetY={stickHeight / 2}
            >
              {/* 2.5D Oblong Stick Side Lip */}
              <Rect
                x={0}
                y={5}
                width={stickWidth}
                height={stickHeight}
                cornerRadius={11}
                fill={palette.bevel}
                stroke="#18120E"
                strokeWidth={1.6}
              />
              {/* Top Carved Stick Face */}
              <Rect
                x={0}
                y={0}
                width={stickWidth}
                height={stickHeight - 5}
                cornerRadius={11}
                fill={palette.body}
                stroke={canClickRoll ? '#F7C744' : palette.stroke}
                strokeWidth={canClickRoll ? 2.2 : 1.75}
              />
              {/* Top highlight sheen */}
              <Rect
                x={8}
                y={3}
                width={stickWidth - 16}
                height={5}
                cornerRadius={3}
                fill="rgba(255, 255, 255, 0.24)"
              />

              {/* Active Seat Pigment Band */}
              <Rect
                x={10}
                y={8}
                width={7}
                height={stickHeight - 21}
                cornerRadius={3.5}
                fill={activeColor}
                stroke="#1A1410"
                strokeWidth={1}
              />

              <Group opacity={currentRoll === null && !animating ? 0.36 : 1}>
                <Group x={106} y={(stickHeight - 5) / 2}>
                  {PIP_LAYOUTS[activeFace].map(([px, py], i) => (
                    <Circle
                      key={`pip-${i}`}
                      x={px}
                      y={py}
                      radius={5.4}
                      fill={palette.pip}
                    />
                  ))}
                </Group>

                <Rect
                  x={168}
                  y={10}
                  width={1.5}
                  height={stickHeight - 25}
                  fill={palette.stroke}
                  opacity={0.45}
                />

                <Group x={186} y={13} scaleX={32 / 24} scaleY={32 / 24}>
                  <Path
                    data={SCULPTED_TRADITIONAL_SET[unlockedPiece].bodyPath}
                    fill={palette.glyph}
                  />
                  <Path
                    data={SCULPTED_TRADITIONAL_SET[unlockedPiece].detailPath}
                    stroke={palette.body}
                    strokeWidth={1.35}
                    strokeScaleEnabled={false}
                    lineCap="round"
                    lineJoin="round"
                  />
                </Group>
              </Group>
            </Group>
          </Layer>
        </Stage>
      </div>

      {/* Sculpted 4-Face Piece Parity Medallion Strip */}
      <div className="grid w-full grid-cols-4 gap-1.5">
        {PARITY_FACES.map((item) => {
          const isMatched = currentRoll === item.face
          const art = SCULPTED_TRADITIONAL_SET[item.type]
          return (
            <div
              key={item.face}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-1.5 py-1.5 text-center transition ${
                isMatched
                  ? 'border-[#F7C744] bg-gradient-to-b from-[#4B3914] to-[#32250C] text-[#FFF9EE] shadow-[0_2px_0_#14100D]'
                  : 'border-[#3E332A] bg-[#1B1612] text-[#A99B87]'
              }`}
            >
              <div className="flex items-center gap-1">
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                  <path
                    d={art.bodyPath}
                    fill={isMatched ? '#F7C744' : '#8D7F6C'}
                  />
                </svg>
                <span className="font-mono text-xs font-extrabold tabular-nums">
                  {item.face}
                </span>
              </div>
              <span className="text-[10px] font-bold tracking-tight">{item.name}</span>
            </div>
          )
        })}
      </div>

      {/* Primary Roll Action + Explicit Raja Override Clarity */}
      <div className="flex w-full items-center justify-between gap-3">
        <div className="min-w-0 text-xs text-[#C8BBA7]">
          {currentRoll !== null ? (
            <span>
              Rolled{' '}
              <strong className="font-mono text-[#FFD35A]">{currentRoll}</strong>
              {' · '}
              <strong className="text-[#FFF9EE]">
                {PIECE_SANSKRIT_NAMES[unlockedPiece]}
              </strong>
              {' · '}
              <span className="text-[#B3A693]">Raja Override active</span>
            </span>
          ) : isMyTurn ? (
            <span className="font-semibold text-[#FFF9EE]">
              Cast the Pashaka stick · Raja moves on any roll
            </span>
          ) : (
            <span>Awaiting {activePlayerName || currentTurn} roll…</span>
          )}
        </div>

        <GameButton
          variant={canClickRoll ? 'gold' : 'slate'}
          size="md"
          onClick={onRequestRoll}
          disabled={!canClickRoll}
        >
          {animating ? 'Casting…' : 'Roll Pashaka'}
        </GameButton>
      </div>
    </div>
  )
}
