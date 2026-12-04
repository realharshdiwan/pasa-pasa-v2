import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, Eye, Sparkles, Volume2, VolumeX, Wallet } from 'lucide-react'
import {
  applyDieRoll,
  applyMove,
  createInitialGameState,
  type DieFace,
  type GameState,
  type Position,
} from '@pasa/engine'
import { parseAbi } from 'viem'
import { useAccount, useConnect, useDisconnect, useSwitchChain, useWriteContract } from 'wagmi'
import { base } from 'wagmi/chains'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { useMatchStore } from '../store/matchStore'
import {
  ATELIER_CATALOG,
  STICK_SKIN_PALETTES,
  BOARD_THEME_PALETTES,
  applyCosmeticToLoadout,
  type BoardThemeId,
  type CatalogItem,
  type CosmeticCategory,
  type EquippedLoadout,
  type PieceSetId,
  type StickSkinId,
} from '../utils/cosmetics'
import { SCULPTED_TRADITIONAL_SET, SEAT_PIGMENTS } from '../utils/pieceArt'
import {
  isAudioMuted,
  playDieResultSound,
  playSinhasanaSound,
  playVrihannaukaSound,
  setActiveSoundPack,
  setAudioMuted,
} from '../utils/sound'
import BoardView from './Board'
import MiniaturePreview from './MiniaturePreview'
import PashakaStick from './PashakaStick'
import GameBrandMark from './game-ui/GameBrandMark'
import GameButton from './game-ui/GameButton'
import GameSlab from './game-ui/GameSlab'

const ERC20_TRANSFER_ABI = parseAbi([
  'function transfer(address to, uint256 value) returns (bool)',
])

type CategoryFilter = 'all' | 'board_theme' | 'stick_skin' | 'piece_set' | 'flourish'
type PaymentCurrency = 'INR' | 'USDC'

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All Craftwork' },
  { id: 'board_theme', label: 'Boards' },
  { id: 'stick_skin', label: 'Pashaka Sticks' },
  { id: 'piece_set', label: 'Piece Sets' },
  { id: 'flourish', label: 'Flourishes' },
]

const CATEGORY_LABELS: Record<CosmeticCategory, string> = {
  board_theme: 'Board Material',
  stick_skin: 'Pashaka Stick',
  piece_set: 'Piece Set',
  flourish: 'Flourish & Sound Pack',
  sound_pack: 'Sound Pack',
  avatar_frame: 'Avatar Frame',
}

function formatInr(paise: number): string {
  if (paise <= 0) return 'Included'
  return `₹${Math.round(paise / 100)}`
}

function formatUsdc(micro: number): string {
  if (micro <= 0) return 'Included'
  return `${(micro / 1_000_000).toFixed(2)} USDC`
}

function createShowcaseGameState(): GameState {
  let state = createInitialGameState({
    matchId: 'atelier-preview',
    ruleEngine: 'sabha_diceless',
    queueType: '4p_rapid',
    isRanked: false,
  })
  state = applyMove(state, 'red', { row: 0, col: 0 }, { row: 2, col: 2 })
  state = applyMove(state, 'blue', { row: 1, col: 7 }, { row: 2, col: 5 })
  state = applyMove(state, 'yellow', { row: 6, col: 4 }, { row: 5, col: 4 })
  state = applyMove(state, 'green', { row: 7, col: 0 }, { row: 5, col: 2 })
  return {
    ...state,
    ruleEngine: 'classic_dice',
    currentTurn: 'red',
    currentRoll: null,
  }
}

async function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  if ((window as unknown as { Razorpay?: unknown }).Razorpay) return true
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

function CardSpecimen({
  item,
  isPreviewed = false,
  activePieceSet = 'traditional_carved',
}: {
  item: CatalogItem
  isPreviewed?: boolean
  activePieceSet?: PieceSetId
}) {
  if (item.category === 'board_theme') {
    const pal = BOARD_THEME_PALETTES[item.id as BoardThemeId] ?? BOARD_THEME_PALETTES.classic_sandstone
    return (
      <div className="flex h-32 items-center justify-center rounded-xl border-2 border-[#3E332A] bg-[#16120F]">
        <div
          className="grid h-24 w-24 grid-cols-2 grid-rows-2 overflow-hidden rounded-lg border-2 shadow-md"
          style={{ borderColor: pal.border }}
        >
          <div style={{ backgroundColor: pal.light }} />
          <div style={{ backgroundColor: pal.dark }} />
          <div style={{ backgroundColor: pal.dark }} />
          <div style={{ backgroundColor: pal.light }} />
        </div>
      </div>
    )
  }

  if (item.category === 'stick_skin') {
    const skin = STICK_SKIN_PALETTES[item.id as StickSkinId] ?? STICK_SKIN_PALETTES.carved_ivory
    return (
      <div className="flex h-32 items-center justify-center rounded-xl border-2 border-[#3E332A] bg-[#16120F]">
        <svg viewBox="0 0 180 56" className="h-16 w-44" aria-hidden="true">
          <rect x="8" y="8" width="164" height="40" rx="8" fill={skin.bevel} />
          <rect
            x="8"
            y="4"
            width="164"
            height="38"
            rx="8"
            fill={skin.body}
            stroke={skin.stroke}
            strokeWidth="1.8"
          />
          <rect x="16" y="10" width="4" height="26" rx="2" fill={SEAT_PIGMENTS.red.primary} />
          <circle cx="64" cy="17" r="3.4" fill={skin.pip} />
          <circle cx="94" cy="17" r="3.4" fill={skin.pip} />
          <circle cx="64" cy="29" r="3.4" fill={skin.pip} />
          <circle cx="94" cy="29" r="3.4" fill={skin.pip} />
          <line x1="120" y1="10" x2="120" y2="36" stroke={skin.stroke} strokeOpacity="0.45" />
          <g transform="translate(133, 11) scale(0.95)">
            <path d={SCULPTED_TRADITIONAL_SET.gaja.bodyPath} fill={skin.glyph} />
            <path
              d={SCULPTED_TRADITIONAL_SET.gaja.detailPath}
              fill="none"
              stroke={skin.body}
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      </div>
    )
  }

  if (item.category === 'piece_set') {
    const pieceSetId = item.id as PieceSetId
    const seats = ['red', 'blue', 'yellow', 'green'] as const
    const types = ['raja', 'gaja', 'ashva', 'nauka'] as const
    const mode = isPreviewed ? 'always' : 'if-cached'
    return (
      <div className="flex h-32 items-center justify-center gap-2 rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3">
        {types.map((t, idx) => (
          <MiniaturePreview
            key={t}
            type={t}
            controllerColor={seats[idx]}
            originColor={seats[idx]}
            pieceSet={pieceSetId}
            preferAtlas={mode}
            size={54}
            bucketPx={96}
          />
        ))}
      </div>
    )
  }

  const isWave = item.id === 'vrihannauka_wave'
  return (
    <div className="flex h-32 items-center justify-center rounded-xl border-2 border-[#3E332A] bg-[#16120F]">
      <svg viewBox="0 0 96 96" className="h-24 w-24" aria-hidden="true">
        <circle
          cx="48"
          cy="48"
          r="34"
          fill="none"
          stroke={isWave ? '#2EB374' : '#F7C744'}
          strokeOpacity="0.78"
          strokeWidth="2.2"
          strokeDasharray={isWave ? undefined : '6 4'}
        />
        <circle
          cx="48"
          cy="48"
          r="24"
          fill="none"
          stroke={isWave ? '#F7C744' : '#E38B1D'}
          strokeOpacity="0.92"
          strokeWidth="2.2"
        />
        <foreignObject x="26" y="26" width="44" height="44">
          <div className="flex h-full w-full items-center justify-center">
            <MiniaturePreview
              type="nauka"
              controllerColor={isWave ? 'green' : 'yellow'}
              pieceSet={activePieceSet}
              preferAtlas="if-cached"
              size={40}
              bucketPx={64}
            />
          </div>
        </foreignObject>
      </svg>
    </div>
  )
}

interface AtelierStoreProps {
  embeddedDrawer?: boolean
}

export default function AtelierStore({ embeddedDrawer = false }: AtelierStoreProps) {
  const myPlayerId = useMatchStore((s) => s.myPlayerId)
  const equippedLoadout = useMatchStore((s) => s.equippedLoadout)
  const ownedCosmetics = useMatchStore((s) => s.ownedCosmetics)
  const setScreen = useMatchStore((s) => s.setScreen)
  const setLoadout = useMatchStore((s) => s.setLoadout)
  const setOwnedCosmetics = useMatchStore((s) => s.setOwnedCosmetics)
  const addOwnedCosmetic = useMatchStore((s) => s.addOwnedCosmetic)

  const [category, setCategory] = useState<CategoryFilter>('all')
  const [currency, setCurrency] = useState<PaymentCurrency>('INR')
  const [selectedItemId, setSelectedItemId] = useState<string>('gilded_royal')
  const [previewLoadout, setPreviewLoadout] = useState<EquippedLoadout>(() => {
    const showcase = ATELIER_CATALOG.find((c) => c.id === 'gilded_royal')
    return showcase ? applyCosmeticToLoadout(equippedLoadout, showcase) : equippedLoadout
  })
  const [previewState, setPreviewState] = useState<GameState>(() => createShowcaseGameState())
  const [previewSelectedSq, setPreviewSelectedSq] = useState<Position | null>(null)
  const [muted, setMuted] = useState(() => isAudioMuted())
  const [busyItemId, setBusyItemId] = useState<string | null>(null)
  const [statusNotice, setStatusNotice] = useState<{
    tone: 'info' | 'success' | 'error'
    text: string
  } | null>(null)

  const { address, chainId, isConnected } = useAccount()
  const { connectors, connectAsync } = useConnect()
  const { disconnect } = useDisconnect()
  const { switchChainAsync } = useSwitchChain()
  const { writeContractAsync } = useWriteContract()

  useEffect(() => {
    setActiveSoundPack(previewLoadout.soundPack)
    return () => {
      setActiveSoundPack(equippedLoadout.soundPack)
    }
  }, [equippedLoadout.soundPack, previewLoadout.soundPack])

  const getAuthToken = useCallback(async (): Promise<string> => {
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.auth.getSession()
      if (data.session?.access_token) {
        return data.session.access_token
      }
      throw new Error('Sign in with your Pasa account to complete Atelier purchases.')
    }
    return `local:${myPlayerId || 'guest'}`
  }, [myPlayerId])

  const refreshInventoryFromServer = useCallback(async () => {
    try {
      const token = await getAuthToken()
      const res = await fetch('/api/store/inventory', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) {
        const data = (await res.json()) as { ownedIds?: string[] }
        if (data.ownedIds) {
          setOwnedCosmetics(data.ownedIds)
        }
      }
    } catch {
      // Ignore unauthenticated inventory fetch
    }
  }, [getAuthToken, setOwnedCosmetics])

  useEffect(() => {
    void refreshInventoryFromServer()
  }, [refreshInventoryFromServer])

  const isEquipped = useCallback(
    (item: CatalogItem): boolean => {
      if (item.category === 'board_theme') return equippedLoadout.boardTheme === item.id
      if (item.category === 'stick_skin') return equippedLoadout.stickSkin === item.id
      if (item.category === 'piece_set') return equippedLoadout.pieceSet === item.id
      if (item.category === 'flourish') return equippedLoadout.flourish === item.id
      if (item.category === 'sound_pack') return equippedLoadout.soundPack === item.id
      return equippedLoadout.avatarFrame === item.id
    },
    [equippedLoadout],
  )

  const handlePreviewItem = (item: CatalogItem) => {
    setSelectedItemId(item.id)
    setPreviewLoadout((prev) => applyCosmeticToLoadout(prev, item))
    setStatusNotice(null)
  }

  const handleEquip = async (item: CatalogItem) => {
    setBusyItemId(item.id)
    setStatusNotice(null)
    try {
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.rpc('equip_cosmetic', {
          p_cosmetic_id: item.id,
        })
        if (error) {
          throw new Error(error.message)
        }
        if (data && typeof data === 'object') {
          setLoadout(data as Partial<EquippedLoadout>)
        } else {
          setLoadout(applyCosmeticToLoadout(equippedLoadout, item))
        }
      } else {
        setLoadout(applyCosmeticToLoadout(equippedLoadout, item))
      }
      setPreviewLoadout((prev) => applyCosmeticToLoadout(prev, item))
      setStatusNotice({ tone: 'success', text: `Equipped ${item.name}.` })
    } catch (err) {
      setStatusNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to equip item.',
      })
    } finally {
      setBusyItemId(null)
    }
  }

  const handleBuyItem = async (item: CatalogItem) => {
    setBusyItemId(item.id)
    setStatusNotice(null)
    try {
      const token = await getAuthToken()
      const provider = currency === 'INR' ? 'razorpay' : 'base_usdc'

      if (provider === 'razorpay') {
        const orderRes = await fetch('/api/store/create-order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ cosmeticId: item.id, provider: 'razorpay' }),
        })
        const orderData = (await orderRes.json()) as {
          error?: string
          orderId?: string
          externalOrderId?: string
          amount?: number
          currency?: string
          keyId?: string | null
          itemName?: string
        }
        if (!orderRes.ok) {
          throw new Error(orderData.error || 'Failed to initiate Razorpay order.')
        }

        if (!orderData.keyId) {
          setStatusNotice({
            tone: 'info',
            text: `Order ${orderData.externalOrderId} created (${formatInr(item.priceInrPaise)}). Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Secrets to open live UPI/Card checkout.`,
          })
          return
        }

        const loaded = await loadRazorpayScript()
        if (!loaded) {
          throw new Error('Could not load Razorpay Checkout script.')
        }

        const RazorpayCtor = (
          window as unknown as {
            Razorpay: new (opts: Record<string, unknown>) => { open: () => void }
          }
        ).Razorpay

        const rzp = new RazorpayCtor({
          key: orderData.keyId,
          amount: orderData.amount,
          currency: orderData.currency || 'INR',
          name: 'Pasa Atelier',
          description: `${item.name} — One-Way Account Cosmetic`,
          order_id: orderData.externalOrderId,
          theme: { color: '#2D231B' },
          handler: async () => {
            setStatusNotice({
              tone: 'info',
              text: 'Payment authorized — confirming webhook settlement…',
            })
            for (let attempt = 0; attempt < 8; attempt += 1) {
              await new Promise((r) => window.setTimeout(r, 1200))
              const invRes = await fetch('/api/store/inventory', {
                headers: { Authorization: `Bearer ${token}` },
              })
              if (invRes.ok) {
                const inv = (await invRes.json()) as { ownedIds?: string[] }
                if (inv.ownedIds?.includes(item.id)) {
                  setOwnedCosmetics(inv.ownedIds)
                  await handleEquip(item)
                  setStatusNotice({
                    tone: 'success',
                    text: `${item.name} unlocked and equipped permanently.`,
                  })
                  return
                }
              }
            }
            setStatusNotice({
              tone: 'info',
              text: 'Payment received; item will appear in your inventory once webhook settles.',
            })
          },
        })
        rzp.open()
        return
      }

      let activeAddress = address
      if (!isConnected || !activeAddress) {
        const connector = connectors[0]
        if (!connector) {
          throw new Error(
            'No browser wallet detected. Install Coinbase Wallet or MetaMask to pay in Base USDC.',
          )
        }
        const connected = await connectAsync({ connector })
        activeAddress = connected.accounts[0]
      }

      if (chainId !== base.id) {
        await switchChainAsync({ chainId: base.id })
      }

      const orderRes = await fetch('/api/store/create-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ cosmeticId: item.id, provider: 'base_usdc' }),
      })
      const orderData = (await orderRes.json()) as {
        error?: string
        orderId?: string
        treasuryAddress?: `0x${string}`
        usdcContract?: `0x${string}`
        amountMicro?: number
      }
      if (
        !orderRes.ok ||
        !orderData.orderId ||
        !orderData.treasuryAddress ||
        !orderData.usdcContract ||
        !orderData.amountMicro
      ) {
        throw new Error(orderData.error || 'Failed to create Base USDC order.')
      }

      const txHash = await writeContractAsync({
        address: orderData.usdcContract,
        abi: ERC20_TRANSFER_ABI,
        functionName: 'transfer',
        args: [orderData.treasuryAddress, BigInt(orderData.amountMicro)],
        chainId: base.id,
      })

      const verifyRes = await fetch('/api/webhooks/crypto', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId: orderData.orderId,
          txHash,
        }),
      })
      const verifyData = (await verifyRes.json()) as { ok?: boolean; error?: string }
      if (!verifyRes.ok || !verifyData.ok) {
        throw new Error(verifyData.error || 'Base USDC verification pending or failed.')
      }

      addOwnedCosmetic(item.id)
      await handleEquip(item)
      setStatusNotice({
        tone: 'success',
        text: `${item.name} verified on Base and permanently bound to your account.`,
      })
    } catch (err) {
      setStatusNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Checkout cancelled or failed.',
      })
    } finally {
      setBusyItemId(null)
    }
  }

  const handlePreviewRoll = () => {
    setPreviewState((prev) => {
      if (prev.currentRoll !== null) {
        const faces: DieFace[] = [2, 3, 4, 5]
        const nextFace = faces[(faces.indexOf(prev.currentRoll) + 1) % faces.length]
        playDieResultSound()
        return { ...prev, currentRoll: nextFace }
      }
      return applyDieRoll(prev, prev.currentTurn)
    })
  }

  const handlePreviewMove = (from: Position, to: Position) => {
    try {
      setPreviewState((prev) => {
        const next = applyMove(prev, prev.currentTurn, from, to)
        return { ...next, currentTurn: 'red', currentRoll: null }
      })
      setPreviewSelectedSq(null)
    } catch {
      setPreviewSelectedSq(null)
    }
  }

  const handleTriggerFlourishDemo = () => {
    if (previewLoadout.soundPack === 'vrihannauka_wave') {
      playVrihannaukaSound()
    } else {
      playSinhasanaSound()
    }
    setStatusNotice({
      tone: 'info',
      text:
        previewLoadout.flourish === 'vrihannauka_wave'
          ? 'Previewing Ganga Ripple & Conch Chime audio-visual flourish.'
          : 'Previewing Classic Capture & Ivory Clack acoustics.',
    })
  }

  const filteredCatalog = useMemo(
    () =>
      ATELIER_CATALOG.filter((item) =>
        category === 'all' ? true : item.category === category,
      ),
    [category],
  )

  const inspectedItem = useMemo(
    () => ATELIER_CATALOG.find((c) => c.id === selectedItemId) ?? ATELIER_CATALOG[0],
    [selectedItemId],
  )

  const inspectedOwned = ownedCosmetics.includes(inspectedItem.id)
  const inspectedEquipped = isEquipped(inspectedItem)

  const utilityControls = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#C2B5A2]">
        <span>One-Way Cosmetics</span>
        <span aria-hidden="true">·</span>
        <span>Non-Transferable</span>
        <span aria-hidden="true">·</span>
        <span>Zero Gameplay Advantage</span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            const next = !muted
            setAudioMuted(next)
            setMuted(next)
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border-2 border-[#3E332A] bg-[#241D18] text-[#D7C9B5] hover:border-[#F7C744] hover:text-[#FFF9EE]"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        {isConnected && address ? (
          <GameButton variant="slate" size="sm" onClick={() => disconnect()}>
            <Wallet className="h-3.5 w-3.5 text-[#2EB374]" />
            <span className="font-mono">{`${address.slice(0, 6)}…${address.slice(-4)}`}</span>
          </GameButton>
        ) : (
          <GameButton
            variant="slate"
            size="sm"
            onClick={async () => {
              const connector = connectors[0]
              if (connector) {
                try {
                  await connectAsync({ connector })
                } catch (err) {
                  setStatusNotice({
                    tone: 'error',
                    text: err instanceof Error ? err.message : 'Wallet connection declined.',
                  })
                }
              } else {
                setStatusNotice({
                  tone: 'info',
                  text: 'No EVM wallet extension found; INR (UPI / Card) checkout works without a wallet.',
                })
              }
            }}
          >
            <Wallet className="h-3.5 w-3.5 text-[#F6B92B]" />
            <span>Connect Base Wallet</span>
          </GameButton>
        )}
      </div>
    </div>
  )

  const content = (
    <div className="flex flex-col gap-6">
      {embeddedDrawer && utilityControls}

      {/* Live Interactive 2.5D Preview Showcase */}
      <GameSlab
        surface="dark"
        className="grid grid-cols-1 items-stretch gap-6 p-5 lg:grid-cols-12"
      >
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-[#3E332A] bg-[#16120F] p-3 lg:col-span-6">
          <BoardView
            gameState={previewState}
            mySeat="red"
            boardTheme={previewLoadout.boardTheme}
            pieceSet={previewLoadout.pieceSet}
            flourish={previewLoadout.flourish}
            maxSize={embeddedDrawer ? 310 : 370}
            selectedSquare={previewSelectedSq}
            onSelectSquare={setPreviewSelectedSq}
            onCommitMove={handlePreviewMove}
          />
        </div>

        <div className="flex flex-col justify-between gap-4 lg:col-span-6">
          <div className="space-y-1.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#F6B92B]">
              Live Preview · {CATEGORY_LABELS[inspectedItem.category]}
            </p>
            <h2 className="font-display text-2xl font-extrabold text-[#FFF9EE] text-balance">
              {inspectedItem.name}
            </h2>
            <p className="max-w-lg text-sm leading-relaxed text-[#D7C9B5]">
              {inspectedItem.description}
            </p>
          </div>

          <div className="border-t border-[#3E332A] pt-4">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-[#C2B5A2]">
              <span>Oblong Pashaka Stick Preview</span>
              <button
                type="button"
                onClick={handleTriggerFlourishDemo}
                className="flex min-h-[36px] items-center gap-1 font-extrabold text-[#FFD35A] hover:underline whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Test Audio &amp; Flourish</span>
              </button>
            </div>
            <PashakaStick
              ruleEngine="classic_dice"
              currentTurn="red"
              currentRoll={previewState.currentRoll}
              skin={previewLoadout.stickSkin}
              isMyTurn
              isPlaying
              onRequestRoll={handlePreviewRoll}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#3E332A] pt-4">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-xl font-extrabold tabular-nums text-[#FFD35A]">
                {currency === 'INR'
                  ? formatInr(inspectedItem.priceInrPaise)
                  : formatUsdc(inspectedItem.priceUsdcMicro)}
              </span>
              {!inspectedItem.isDefault && (
                <span className="font-mono text-xs tabular-nums text-[#9E9180]">
                  {currency === 'INR'
                    ? `or ${formatUsdc(inspectedItem.priceUsdcMicro)}`
                    : `or ${formatInr(inspectedItem.priceInrPaise)}`}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <GameButton
                variant="slate"
                size="md"
                onClick={() => {
                  setPreviewLoadout(equippedLoadout)
                  setSelectedItemId(equippedLoadout.boardTheme)
                  setPreviewState(createShowcaseGameState())
                  setStatusNotice(null)
                }}
              >
                Reset Preview
              </GameButton>

              {inspectedOwned ? (
                <GameButton
                  variant={inspectedEquipped ? 'slate' : 'emerald'}
                  size="md"
                  disabled={inspectedEquipped || busyItemId === inspectedItem.id}
                  onClick={() => void handleEquip(inspectedItem)}
                >
                  {inspectedEquipped && <Check className="h-3.5 w-3.5 text-[#2EB374]" />}
                  <span>{inspectedEquipped ? 'Equipped' : 'Equip Cosmetic'}</span>
                </GameButton>
              ) : (
                <GameButton
                  variant="gold"
                  size="md"
                  disabled={busyItemId === inspectedItem.id}
                  onClick={() => void handleBuyItem(inspectedItem)}
                >
                  {busyItemId === inspectedItem.id
                    ? 'Processing…'
                    : currency === 'INR'
                      ? `Acquire with UPI / Card (${formatInr(inspectedItem.priceInrPaise)})`
                      : `Acquire with Base USDC (${formatUsdc(inspectedItem.priceUsdcMicro)})`}
                </GameButton>
              )}
            </div>
          </div>
        </div>
      </GameSlab>

      {statusNotice && (
        <div
          role="status"
          className={`rounded-xl border-2 px-4 py-3 text-xs font-bold ${
            statusNotice.tone === 'error'
              ? 'border-[#D94842] bg-[#451715] text-[#FFD2D0]'
              : statusNotice.tone === 'success'
                ? 'border-[#2EB374] bg-[#133C29] text-[#E6FFF2]'
                : 'border-[#E38B1D] bg-[#42290D] text-[#FFF1D6]'
          }`}
        >
          {statusNotice.text}
        </div>
      )}

      {/* Filter Bar & Dual Currency Toggle */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 rounded-2xl border-2 border-[#3E332A] bg-[#16120F] p-1">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`min-h-[44px] whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                category === tab.id
                  ? 'bg-[#3C3128] text-[#FFD35A]'
                  : 'text-[#B3A693] hover:text-[#FFF9EE]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div
          className="flex items-center gap-1 rounded-2xl border-2 border-[#3E332A] bg-[#16120F] p-1"
          role="group"
          aria-label="Checkout currency"
        >
          <button
            type="button"
            onClick={() => setCurrency('INR')}
            className={`min-h-[44px] whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
              currency === 'INR'
                ? 'bg-[#3C3128] text-[#FFD35A]'
                : 'text-[#B3A693] hover:text-[#FFF9EE]'
            }`}
          >
            INR (UPI / Card)
          </button>
          <button
            type="button"
            onClick={() => setCurrency('USDC')}
            className={`min-h-[44px] whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
              currency === 'USDC'
                ? 'bg-[#3C3128] text-[#FFD35A]'
                : 'text-[#B3A693] hover:text-[#FFF9EE]'
            }`}
          >
            USDC (Base)
          </button>
        </div>
      </section>

      {/* Craftwork Catalog Grid */}
      <section
        className={`grid grid-cols-1 gap-5 md:grid-cols-2 ${embeddedDrawer ? '' : 'lg:grid-cols-3'}`}
      >
        {filteredCatalog.map((item) => {
          const owned = ownedCosmetics.includes(item.id)
          const equipped = isEquipped(item)
          const isPreviewed = selectedItemId === item.id
          const priceLabel =
            currency === 'INR'
              ? formatInr(item.priceInrPaise)
              : formatUsdc(item.priceUsdcMicro)

          return (
            <GameSlab
              key={item.id}
              surface="dark"
              className={`flex flex-col justify-between gap-4 p-4 transition ${
                isPreviewed ? 'border-[#F7C744] ring-2 ring-[#F7C744]/35' : ''
              }`}
            >
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => handlePreviewItem(item)}
                  className="block w-full text-left focus:outline-none"
                  aria-label={`Preview ${item.name}`}
                >
                  <CardSpecimen
                    item={item}
                    isPreviewed={previewLoadout.pieceSet === item.id || isPreviewed}
                    activePieceSet={previewLoadout.pieceSet}
                  />
                </button>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#B3A693]">
                      {CATEGORY_LABELS[item.category]}
                    </span>
                    <span
                      className={`font-extrabold ${
                        equipped
                          ? 'text-[#2EB374]'
                          : owned
                            ? 'text-[#FFD35A]'
                            : 'text-[#9E9180]'
                      }`}
                    >
                      {equipped ? 'Equipped' : owned ? 'Owned' : 'Permanent Bind'}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-extrabold text-[#FFF9EE]">
                    {item.name}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#C2B5A2]">{item.description}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[#3E332A] pt-3">
                <span className="font-mono text-sm font-extrabold tabular-nums text-[#FFD35A]">
                  {priceLabel}
                </span>

                <div className="flex items-center gap-2">
                  <GameButton
                    variant="slate"
                    size="sm"
                    onClick={() => handlePreviewItem(item)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Preview</span>
                  </GameButton>

                  {owned ? (
                    <GameButton
                      variant={equipped ? 'slate' : 'emerald'}
                      size="sm"
                      disabled={equipped || busyItemId === item.id}
                      onClick={() => void handleEquip(item)}
                    >
                      {equipped ? 'Equipped' : 'Equip'}
                    </GameButton>
                  ) : (
                    <GameButton
                      variant="gold"
                      size="sm"
                      disabled={busyItemId === item.id}
                      onClick={() => void handleBuyItem(item)}
                    >
                      {busyItemId === item.id ? 'Settling…' : `Acquire ${priceLabel}`}
                    </GameButton>
                  )}
                </div>
              </div>
            </GameSlab>
          )
        })}
      </section>

      <footer className="border-t border-[#382E26] pt-4 text-center text-xs text-[#9E9180]">
        All Atelier cosmetics are strictly one-way, non-transferable, and non-redeemable. Ranked
        ladders and tournaments remain 100% free to enter.
      </footer>
    </div>
  )

  if (embeddedDrawer) {
    return content
  }

  return (
    <main className="arena-backdrop min-h-screen px-6 py-6 text-[#FFF9EE]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-6 border-b-2 border-[#2D241C] pb-5">
          <div className="flex items-center gap-4">
            <GameButton variant="slate" size="md" onClick={() => setScreen('lobby')}>
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Lobby</span>
            </GameButton>
            <GameBrandMark compact />
            <h1 className="font-display text-2xl font-extrabold text-[#FFF9EE]">
              Pasa Atelier
            </h1>
          </div>

          {utilityControls}
        </header>

        {content}
      </div>
    </main>
  )
}
