import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  ShieldCheck,
  Swords,
  Trophy,
  Wallet,
  X,
} from 'lucide-react'
import { keccak256, parseUnits, toHex, type Address, type Hex } from 'viem'
import {
  useAccount,
  useConnect,
  useDisconnect,
  usePublicClient,
  useSwitchChain,
  useWriteContract,
} from 'wagmi'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { useMatchStore } from '../store/matchStore'
import {
  ERC20_ESCROW_ABI,
  PASA_ESCROW_ABI,
  getActiveBaseChainId,
  getBaseExplorerAddressUrl,
  getBaseExplorerTxUrl,
} from '../utils/pasaEscrow'
import type {
  TournamentBracketState,
  TournamentMode,
  WinnerSlotRecord,
} from '../../workers/game-server/src/tournamentBracket'
import sabhaCupEmblemUrl from '../assets/images/sabha_cup_emblem_1796399862359.jpg'
import GameBrandMark from './game-ui/GameBrandMark'
import GameButton from './game-ui/GameButton'
import GameSlab from './game-ui/GameSlab'

interface TournamentEntryView {
  id: string
  user_id: string
  username: string
  team_key: string | null
  payout_wallet_address: string
  seed: number
}

interface TournamentView {
  id: string
  cup_id_bytes32: string
  title: string
  cup_type: 'sabha_cup' | 'sponsored_lobby'
  rule_engine: 'sabha_diceless' | 'classic_dice'
  mode: TournamentMode
  status: 'funding' | 'registration' | 'in_progress' | 'settling' | 'settled' | 'refunded'
  sponsor_address: string
  is_platform_sponsored: boolean
  total_prize_usdc: number
  payout_bps: number[]
  platform_fee_bps: number
  expiry_timestamp: string
  max_participants: number
  bracket_state: TournamentBracketState
  create_tx_hash: string | null
  settlement_tx_hash: string | null
  final_transcript_hash: string | null
  oracle_signature: string | null
  winners_roster: WinnerSlotRecord[] | null
  claimed_slots: number[]
  entries: TournamentEntryView[]
}

type CupFilter = 'all' | 'sabha_cup' | 'sponsored_lobby'

const STATUS_LABELS: Record<TournamentView['status'], string> = {
  funding: 'Awaiting Escrow',
  registration: 'Open Registration',
  in_progress: 'Live Bracket',
  settling: 'Claims Open',
  settled: 'Settled',
  refunded: 'Refunded',
}

function formatUsdcWhole(micro: number): string {
  if (micro <= 0) return 'Prestige Only'
  const whole = micro / 1_000_000
  return Number.isInteger(whole) ? `$${whole} USDC` : `$${whole.toFixed(2)} USDC`
}

function shortHex(val: string | null | undefined): string {
  if (!val) return '—'
  if (val.length <= 14) return val
  return `${val.slice(0, 6)}…${val.slice(-4)}`
}

export default function Tournaments() {
  const myPlayerId = useMatchStore((s) => s.myPlayerId)
  const myUsername = useMatchStore((s) => s.myUsername)
  const setScreen = useMatchStore((s) => s.setScreen)
  const connectToRoom = useMatchStore((s) => s.connectToRoom)

  const [tournaments, setTournaments] = useState<TournamentView[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<CupFilter>('all')
  const [loading, setLoading] = useState(true)
  const [chainId, setChainId] = useState<number>(() =>
    getActiveBaseChainId(import.meta.env.VITE_BASE_CHAIN_ID as string | undefined),
  )
  const [escrowAddress, setEscrowAddress] = useState<Address>(
    ((import.meta.env.VITE_PASA_ESCROW_ADDRESS as string | undefined) ||
      '0x0000000000000000000000000000000000000000') as Address,
  )
  const [usdcAddress, setUsdcAddress] = useState<Address>(
    '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  )

  const [teamNameDraft, setTeamNameDraft] = useState('')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ tone: 'info' | 'success' | 'error'; text: string } | null>(
    null,
  )

  const [showHostDrawer, setShowHostDrawer] = useState(false)
  const [hostTitle, setHostTitle] = useState('')
  const [hostMode, setHostMode] = useState<TournamentMode>('2v2_alliance')
  const [hostMaxParticipants, setHostMaxParticipants] = useState<number>(8)
  const [hostPrizeUsdc, setHostPrizeUsdc] = useState<string>('100')
  const [hostSplitPreset, setHostSplitPreset] = useState<'team_50_50' | 'top4' | 'top2'>('team_50_50')
  const [hostExpiryDays, setHostExpiryDays] = useState<number>(14)

  const { address, chainId: walletChainId, isConnected } = useAccount()
  const { connectors, connectAsync } = useConnect()
  const { disconnect } = useDisconnect()
  const { switchChainAsync } = useSwitchChain()
  const { writeContractAsync } = useWriteContract()
  const publicClient = usePublicClient({ chainId })

  const getAuthToken = useCallback(async (): Promise<string> => {
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.auth.getSession()
      if (data.session?.access_token) return data.session.access_token
      throw new Error('Sign in with your Pasa account to register or sponsor cups.')
    }
    return `local:${myPlayerId || 'guest'}`
  }, [myPlayerId])

  const loadTournaments = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/tournaments')
      const data = (await res.json()) as {
        tournaments?: TournamentView[]
        chainId?: number
        escrowAddress?: Address
        usdcAddress?: Address
      }
      const list = data.tournaments ?? []
      setTournaments(list)
      if (data.chainId) setChainId(data.chainId)
      if (data.escrowAddress) setEscrowAddress(data.escrowAddress)
      if (data.usdcAddress) setUsdcAddress(data.usdcAddress)
      setSelectedId((prev) => {
        if (prev && list.some((t) => t.id === prev)) return prev
        return list[0]?.id ?? null
      })
    } catch {
      setNotice({ tone: 'error', text: 'Unable to load Sabha Arena cups right now.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTournaments()
  }, [loadTournaments])

  const connectSmartWallet = useCallback(async (): Promise<Address | null> => {
    if (isConnected && address) return address
    const coinbase = connectors.find((c) => c.id.toLowerCase().includes('coinbase')) ?? connectors[0]
    if (!coinbase) {
      setNotice({
        tone: 'error',
        text: 'No wallet connector available. Enable Coinbase Smart Wallet or MetaMask.',
      })
      return null
    }
    try {
      const res = await connectAsync({ connector: coinbase })
      return res.accounts[0] ?? null
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Wallet connection was cancelled.',
      })
      return null
    }
  }, [address, connectAsync, connectors, isConnected])

  const filteredTournaments = useMemo(
    () =>
      tournaments.filter((t) => {
        if (filter === 'all') return true
        return t.cup_type === filter
      }),
    [filter, tournaments],
  )

  const activeTournament = useMemo(
    () =>
      filteredTournaments.find((t) => t.id === selectedId) ??
      tournaments.find((t) => t.id === selectedId) ??
      filteredTournaments[0] ??
      null,
    [filteredTournaments, selectedId, tournaments],
  )

  const isRegisteredInActive = useMemo(
    () => Boolean(activeTournament?.entries.some((e) => e.user_id === myPlayerId)),
    [activeTournament, myPlayerId],
  )

  const handleRegisterFree = async (cup: TournamentView) => {
    setBusyAction(`reg:${cup.id}`)
    setNotice(null)
    try {
      let payoutWallet = address
      if (cup.total_prize_usdc > 0 && !payoutWallet) {
        payoutWallet = (await connectSmartWallet()) ?? undefined
        if (!payoutWallet) {
          setBusyAction(null)
          return
        }
      }

      const token = await getAuthToken()
      const res = await fetch('/api/tournaments/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          tournamentId: cup.id,
          username: myUsername,
          walletAddress: payoutWallet,
          teamKey: cup.mode === '2v2_alliance' ? teamNameDraft : undefined,
        }),
      })
      const data = (await res.json()) as {
        error?: string
        tournament?: TournamentView
        entries?: TournamentEntryView[]
      }
      if (!res.ok) {
        throw new Error(data.error || 'Could not register for tournament.')
      }

      await loadTournaments()
      setNotice({
        tone: 'success',
        text:
          data.tournament?.status === 'in_progress'
            ? `Registered free for ${cup.title}. Bracket is full — Round 1 rooms are live.`
            : `Registered free for ${cup.title}. Your seat is locked with zero entry fee.`,
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Registration failed.',
      })
    } finally {
      setBusyAction(null)
    }
  }

  const handleJoinMatchRoom = (cup: TournamentView, roomCode: string, matchId: string) => {
    connectToRoom({
      roomCode,
      matchId,
      tournamentId: cup.id,
      ruleEngine: 'sabha_diceless',
      queueType: cup.mode,
      timeControlType: 'fischer_5_3',
      isRanked: false,
      autoFillBots: false,
    })
  }

  const handleClaimPrize = async (cup: TournamentView, slot: WinnerSlotRecord) => {
    if (!cup.oracle_signature || !cup.final_transcript_hash || !cup.winners_roster) {
      setNotice({ tone: 'error', text: 'Oracle settlement attestation is not ready yet.' })
      return
    }
    if (escrowAddress === '0x0000000000000000000000000000000000000000') {
      setNotice({
        tone: 'error',
        text: 'Configure VITE_PASA_ESCROW_ADDRESS to execute live Base claims.',
      })
      return
    }

    setBusyAction(`claim:${slot.slotIndex}`)
    setNotice(null)
    try {
      const connectedAddr = await connectSmartWallet()
      if (!connectedAddr) {
        setBusyAction(null)
        return
      }
      if (walletChainId !== chainId) {
        await switchChainAsync({ chainId })
      }

      const winnersArray = cup.winners_roster.map((w) => w.walletAddress as Address)
      const txHash = await writeContractAsync({
        address: escrowAddress,
        abi: PASA_ESCROW_ABI,
        functionName: 'claimPrize',
        args: [
          cup.cup_id_bytes32 as Hex,
          BigInt(slot.slotIndex),
          winnersArray,
          cup.final_transcript_hash as Hex,
          cup.oracle_signature as Hex,
        ],
        chainId,
      })

      setNotice({
        tone: 'info',
        text: `Claim transaction broadcast (${shortHex(txHash)}) — confirming on Base…`,
      })

      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash: txHash })
      }

      const confirmRes = await fetch('/api/tournaments/confirm-claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: cup.id,
          slotIndex: slot.slotIndex,
          txHash,
        }),
      })
      const confirmData = (await confirmRes.json()) as { error?: string }
      if (!confirmRes.ok) {
        throw new Error(confirmData.error || 'Base receipt check failed.')
      }

      await loadTournaments()
      setNotice({
        tone: 'success',
        text: `Claimed ${formatUsdcWhole(slot.amountUsdc)} directly from PasaEscrow.`,
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Prize claim failed or was rejected.',
      })
    } finally {
      setBusyAction(null)
    }
  }

  const handleHostSponsoredCup = async (e: React.FormEvent) => {
    e.preventDefault()
    setNotice(null)

    const cleanTitle = hostTitle.trim()
    const prizeFloat = Number(hostPrizeUsdc)
    if (cleanTitle.length < 3) {
      setNotice({ tone: 'error', text: 'Enter a cup title (at least 3 characters).' })
      return
    }
    if (!Number.isFinite(prizeFloat) || prizeFloat <= 0) {
      setNotice({ tone: 'error', text: 'Sponsored USDC prize pool must be greater than 0.' })
      return
    }
    if (escrowAddress === '0x0000000000000000000000000000000000000000') {
      setNotice({
        tone: 'error',
        text: 'Deploy PasaEscrow on Base and set VITE_PASA_ESCROW_ADDRESS in your environment before locking USDC.',
      })
      return
    }

    const payoutBps =
      hostSplitPreset === 'team_50_50'
        ? [5000, 5000]
        : hostSplitPreset === 'top2'
          ? [6500, 3500]
          : [5000, 3000, 1000, 1000]

    setBusyAction('host')
    try {
      const sponsorAddr = await connectSmartWallet()
      if (!sponsorAddr) {
        setBusyAction(null)
        return
      }
      if (walletChainId !== chainId) {
        await switchChainAsync({ chainId })
      }

      const amountUnits = parseUnits(prizeFloat.toFixed(6), 6)
      const cupId = keccak256(
        toHex(`pasa:${sponsorAddr.toLowerCase()}:${cleanTitle}:${Date.now()}`),
      )
      const expiryUnix = BigInt(Math.floor(Date.now() / 1000) + hostExpiryDays * 86_400)

      setNotice({
        tone: 'info',
        text: 'Step 1/2: Approve USDC transfer to PasaEscrow in your wallet…',
      })
      const approveHash = await writeContractAsync({
        address: usdcAddress,
        abi: ERC20_ESCROW_ABI,
        functionName: 'approve',
        args: [escrowAddress, amountUnits],
        chainId,
      })
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash: approveHash })
      }

      setNotice({
        tone: 'info',
        text: 'Step 2/2: Lock USDC prize pool in PasaEscrow.createCup…',
      })
      const createHash = await writeContractAsync({
        address: escrowAddress,
        abi: PASA_ESCROW_ABI,
        functionName: 'createCup',
        args: [cupId, amountUnits, expiryUnix, payoutBps, false],
        chainId,
      })
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash: createHash })
      }

      const token = await getAuthToken()
      const regRes = await fetch('/api/tournaments/register-cup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          txHash: createHash,
          title: cleanTitle,
          mode: hostMode,
          ruleEngine: 'sabha_diceless',
          maxParticipants: hostMaxParticipants,
          isPlatformSponsored: false,
        }),
      })
      const regData = (await regRes.json()) as {
        error?: string
        tournament?: TournamentView
      }
      if (!regRes.ok) {
        throw new Error(regData.error || 'Could not index CupCreated event.')
      }

      setShowHostDrawer(false)
      setHostTitle('')
      await loadTournaments()
      if (regData.tournament?.id) {
        setSelectedId(regData.tournament.id)
      }
      setNotice({
        tone: 'success',
        text: `${cleanTitle} is now open for free player registration on Base.`,
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Sponsored cup creation cancelled or failed.',
      })
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <main className="arena-backdrop min-h-screen px-4 py-5 text-[#FFF9EE] sm:px-6 sm:py-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#2D241C] pb-4 lg:gap-8">
          <div className="flex items-center gap-3">
            <GameButton variant="slate" size="md" onClick={() => setScreen('lobby')}>
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Lobby</span>
            </GameButton>
            <GameBrandMark compact />
            <h1 className="font-display text-2xl font-extrabold text-[#FFF9EE] whitespace-nowrap shrink-0">
              Sabha Arena
            </h1>
          </div>

          <div className="hidden items-center gap-2.5 text-xs font-semibold text-[#C2B5A2] md:flex">
            <span>Free Player Entry</span>
            <span aria-hidden="true">·</span>
            <span>Sabha Diceless Skill Only</span>
            <span aria-hidden="true">·</span>
            <span>Non-Custodial Base Escrow</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isConnected && address ? (
              <GameButton variant="slate" size="md" onClick={() => disconnect()}>
                <Wallet className="h-3.5 w-3.5 text-[#2EB374]" />
                <span className="font-mono">{shortHex(address)}</span>
              </GameButton>
            ) : (
              <GameButton variant="gold" size="md" onClick={() => void connectSmartWallet()}>
                <Wallet className="h-3.5 w-3.5" />
                <span>Connect Smart Wallet</span>
              </GameButton>
            )}
          </div>
        </header>

        {/* Sub-Header Filter & Sponsor Action Bar */}
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 rounded-2xl border-2 border-[#3E332A] bg-[#16120F] p-1">
            {(
              [
                { id: 'all', label: 'All Cups' },
                { id: 'sabha_cup', label: 'Weekly Sabha Cups' },
                { id: 'sponsored_lobby', label: 'Sponsored Cups' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[44px] whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                  filter === tab.id
                    ? 'bg-[#3C3128] text-[#FFD35A]'
                    : 'text-[#B3A693] hover:text-[#FFF9EE]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <GameButton
              variant="slate"
              size="md"
              onClick={() => void loadTournaments()}
              aria-label="Refresh tournaments"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </GameButton>
            <GameButton variant="gold" size="md" onClick={() => setShowHostDrawer(true)}>
              <Plus className="h-3.5 w-3.5" />
              <span>Host a Sponsored Cup</span>
            </GameButton>
          </div>
        </section>

        {notice && (
          <div
            role="status"
            className={`rounded-xl border-2 px-4 py-3 text-xs font-bold ${
              notice.tone === 'error'
                ? 'border-[#D94842] bg-[#451715] text-[#FFD2D0]'
                : notice.tone === 'success'
                  ? 'border-[#2EB374] bg-[#133C29] text-[#E6FFF2]'
                  : 'border-[#E38B1D] bg-[#42290D] text-[#FFF1D6]'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Main 2-Column Split: Tournament List (5 cols) + Bracket & Claim Stage (7 cols) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="flex flex-col gap-3 lg:col-span-5">
            {loading ? (
              <GameSlab surface="dark" className="p-8 text-center text-xs text-[#9E9180]">
                Loading Base tournaments…
              </GameSlab>
            ) : filteredTournaments.length === 0 ? (
              <GameSlab surface="dark" className="p-8 text-center text-xs text-[#9E9180]">
                No tournaments match this filter yet.
              </GameSlab>
            ) : (
              filteredTournaments.map((cup) => {
                const selected = activeTournament?.id === cup.id
                return (
                  <button
                    key={cup.id}
                    type="button"
                    onClick={() => setSelectedId(cup.id)}
                    className={`flex flex-col gap-2.5 rounded-2xl border-2 p-4 text-left transition ${
                      selected
                        ? 'border-[#F7C744] bg-gradient-to-b from-[#362B19] to-[#261E13] shadow-[0_4px_0_#14100D]'
                        : 'border-[#3E332A] bg-gradient-to-b from-[#2A231E] to-[#1F1A16] hover:border-[#8C7A63]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="font-display text-base font-extrabold text-[#FFF9EE]">
                        {cup.title}
                      </h2>
                      <span className="font-mono text-sm font-extrabold tabular-nums text-[#FFD35A] whitespace-nowrap shrink-0">
                        {formatUsdcWhole(cup.total_prize_usdc)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#C2B5A2]">
                      <span className="font-extrabold text-[#FFF9EE]">
                        {STATUS_LABELS[cup.status]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{cup.mode === '2v2_alliance' ? '2v2 Alliance' : '4P Rapid'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {cup.entries.length}/{cup.max_participants} Players
                      </span>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#3E332A] pt-2 text-xs text-[#9E9180]">
                      <span>
                        {cup.is_platform_sponsored
                          ? 'Platform Sponsored · 0% Fee'
                          : `Sponsor ${shortHex(cup.sponsor_address)}`}
                      </span>
                      <span className="font-extrabold text-[#2EB374]">Free Entry</span>
                    </div>
                  </button>
                )
              })
            )}
          </section>

          {/* Right Bracket & Self-Claim Panel */}
          <GameSlab surface="dark" className="flex flex-col gap-5 p-5 sm:p-6 lg:col-span-7">
            {!activeTournament ? (
              <p className="py-12 text-center text-xs text-[#9E9180]">
                Select a cup from the directory to inspect its bracket and escrow status.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#3E332A] pb-4">
                  <div className="flex items-start gap-3.5">
                    <img
                      src={sabhaCupEmblemUrl}
                      alt="Sabha Cup emblem"
                      className="h-14 w-14 shrink-0 rounded-2xl border-2 border-[#D7A859]/70 object-cover shadow-[0_3px_0_#14100D]"
                    />
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#C2B5A2]">
                        <span className="font-extrabold text-[#F7C744]">
                          {STATUS_LABELS[activeTournament.status]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Sabha Diceless Skill Only</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {activeTournament.platform_fee_bps === 0
                            ? '0% Escrow Fee'
                            : `${activeTournament.platform_fee_bps / 100}% Escrow Fee`}
                        </span>
                      </div>
                      <h2 className="font-display text-2xl font-extrabold text-[#FFF9EE] text-balance">
                        {activeTournament.title}
                      </h2>
                      <p className="text-xs text-[#B3A693]">
                        Escrow expires{' '}
                        {new Date(activeTournament.expiry_timestamp).toLocaleDateString()} · Payout
                        splits {activeTournament.payout_bps.map((b) => `${b / 100}%`).join(' / ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <span className="font-mono text-2xl font-extrabold tabular-nums text-[#FFD35A]">
                      {formatUsdcWhole(activeTournament.total_prize_usdc)}
                    </span>
                    {activeTournament.create_tx_hash && (
                      <a
                        href={getBaseExplorerTxUrl(activeTournament.create_tx_hash, chainId)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 text-xs font-bold text-[#D7C9B5] hover:text-[#FFD35A]"
                      >
                        <span>BaseScan Escrow Tx</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {!activeTournament.create_tx_hash &&
                      escrowAddress !== '0x0000000000000000000000000000000000000000' && (
                        <a
                          href={getBaseExplorerAddressUrl(escrowAddress, chainId)}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-xs font-bold text-[#D7C9B5] hover:text-[#FFD35A]"
                        >
                          <span>Escrow Contract</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                  </div>
                </div>

                {/* Free-Entry Registration Bar */}
                {activeTournament.status === 'registration' && (
                  <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border-2 border-[#3E332A] bg-[#16120F] p-4">
                    <div className="space-y-1">
                      <p className="font-display text-sm font-extrabold text-[#FFF9EE]">
                        Free Tournament Entry ({activeTournament.entries.length}/
                        {activeTournament.max_participants} Filled)
                      </p>
                      <p className="text-xs text-[#C2B5A2]">
                        {activeTournament.total_prize_usdc > 0
                          ? 'No entry fee. Bind a Base Smart Wallet so you can self-claim USDC if you place.'
                          : 'No entry fee or wallet required. Bracket launches automatically on fill.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {activeTournament.mode === '2v2_alliance' && !isRegisteredInActive && (
                        <input
                          type="text"
                          value={teamNameDraft}
                          onChange={(e) => setTeamNameDraft(e.target.value)}
                          placeholder="Team name (optional)"
                          maxLength={24}
                          aria-label="Team name"
                          className="min-h-[44px] w-44 rounded-xl border-2 border-[#3E332A] bg-[#221C17] px-3 py-2 text-xs text-[#FFF9EE] placeholder:text-[#8E8171]"
                        />
                      )}

                      <GameButton
                        variant={isRegisteredInActive ? 'slate' : 'emerald'}
                        size="md"
                        disabled={
                          isRegisteredInActive || busyAction === `reg:${activeTournament.id}`
                        }
                        onClick={() => void handleRegisterFree(activeTournament)}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>
                          {isRegisteredInActive
                            ? 'Seat Registered'
                            : busyAction === `reg:${activeTournament.id}`
                              ? 'Registering…'
                              : 'Register Free'}
                        </span>
                      </GameButton>
                    </div>
                  </div>
                )}

                {/* Non-Custodial Winner Self-Claim Panel */}
                {activeTournament.winners_roster && activeTournament.winners_roster.length > 0 && (
                  <div className="space-y-3 rounded-2xl border-2 border-[#F7C744] bg-[#2C2212] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Award className="h-4 w-4 text-[#FFD35A]" />
                        <h3 className="font-display text-sm font-extrabold text-[#FFF9EE]">
                          Winner Self-Claim (Direct Base Escrow)
                        </h3>
                      </div>
                      {activeTournament.final_transcript_hash && (
                        <span className="font-mono text-xs text-[#D7C9B5]">
                          Final Transcript {shortHex(activeTournament.final_transcript_hash)}
                        </span>
                      )}
                    </div>

                    <div className="divide-y divide-[#493A20]">
                      {activeTournament.winners_roster.map((slot) => {
                        const isClaimed = activeTournament.claimed_slots.includes(slot.slotIndex)
                        const isMyWallet =
                          address &&
                          address.toLowerCase() === slot.walletAddress.toLowerCase()
                        return (
                          <div
                            key={slot.slotIndex}
                            className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                          >
                            <div className="flex items-center gap-3">
                              <span className="w-6 font-mono font-extrabold tabular-nums text-[#FFD35A]">
                                #{slot.placement}
                              </span>
                              <div>
                                <p className="font-bold text-[#FFF9EE]">{slot.username}</p>
                                <p className="font-mono text-[#B3A693]">
                                  {shortHex(slot.walletAddress)}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-4">
                              <span className="w-24 text-right font-mono font-extrabold tabular-nums text-[#FFF9EE]">
                                {formatUsdcWhole(slot.amountUsdc)}
                              </span>
                              <div className="flex min-w-[132px] justify-end">
                                {isClaimed ? (
                                  <span className="flex items-center gap-1 font-extrabold text-[#2EB374]">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Claimed</span>
                                  </span>
                                ) : (
                                  <GameButton
                                    variant="gold"
                                    size="sm"
                                    disabled={busyAction === `claim:${slot.slotIndex}`}
                                    onClick={() => void handleClaimPrize(activeTournament, slot)}
                                  >
                                    {busyAction === `claim:${slot.slotIndex}`
                                      ? 'Claiming…'
                                      : isMyWallet
                                        ? 'Claim USDC Prize'
                                        : 'Claim via Wallet'}
                                  </GameButton>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Visual Knockout Bracket Tree */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 font-display text-sm font-extrabold text-[#FFF9EE]">
                      <Trophy className="h-4 w-4 text-[#F6B92B]" />
                      <span>Tournament Bracket</span>
                    </h3>
                    <span className="text-xs text-[#9E9180]">
                      Deterministic transcriptHash attested per table
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {activeTournament.bracket_state.rounds.map((round) => (
                      <div key={round.roundIndex} className="space-y-2.5">
                        <h4 className="border-b border-[#3E332A] pb-1.5 text-xs font-extrabold uppercase tracking-wider text-[#D7A859]">
                          {round.name}
                        </h4>

                        {round.matches.map((match) => (
                          <div
                            key={match.matchSlotId}
                            className="flex flex-col gap-2.5 rounded-xl border-2 border-[#3E332A] bg-[#16120F] p-3"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-mono font-bold text-[#FFF9EE]">
                                {match.matchSlotId}
                              </span>
                              <span className="font-semibold text-[#B3A693]">
                                {match.status === 'finished'
                                  ? 'Verified Complete'
                                  : match.status === 'ready'
                                    ? `Room ${match.roomCode}`
                                    : 'Awaiting Seeding'}
                              </span>
                            </div>

                            {match.entrants.length === 0 ? (
                              <p className="py-2 text-xs text-[#8E8171]">
                                Winners advance from previous round
                              </p>
                            ) : (
                              <div className="space-y-1">
                                {match.entrants.map((ent, idx) => {
                                  const advanced = match.advancing.some(
                                    (a) => a.userId === ent.userId,
                                  )
                                  return (
                                    <div
                                      key={`${match.matchSlotId}-${ent.userId}-${idx}`}
                                      className="flex items-center justify-between text-xs"
                                    >
                                      <span
                                        className={
                                          advanced ? 'font-bold text-[#FFF9EE]' : 'text-[#C2B5A2]'
                                        }
                                      >
                                        {ent.username}
                                        {ent.teamKey ? ` (${ent.teamKey})` : ''}
                                      </span>
                                      {advanced && (
                                        <span className="text-[11px] font-extrabold text-[#2EB374]">
                                          Advanced
                                        </span>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            )}

                            <div className="flex items-center justify-between border-t border-[#2E251D] pt-2 text-xs">
                              {match.transcriptHash ? (
                                <span className="font-mono text-[#9E9180]">
                                  Hash {shortHex(match.transcriptHash)}
                                </span>
                              ) : (
                                <span className="text-[#9E9180]">Sabha Diceless</span>
                              )}

                              {match.roomCode && match.matchId && match.status !== 'finished' && (
                                <GameButton
                                  variant="gold"
                                  size="sm"
                                  onClick={() =>
                                    handleJoinMatchRoom(
                                      activeTournament,
                                      match.roomCode!,
                                      match.matchId!,
                                    )
                                  }
                                >
                                  <Swords className="h-3 w-3" />
                                  <span>Join / Spectate</span>
                                </GameButton>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </GameSlab>
        </div>
      </div>

      {/* Host a Sponsored Cup Modal */}
      {showHostDrawer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Host a Sponsored Cup"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0907]/78 p-4"
        >
          <GameSlab
            surface="dark"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto p-6 text-sm"
          >
            <form onSubmit={(e) => void handleHostSponsoredCup(e)}>
              <div className="mb-4 flex items-center justify-between border-b border-[#3E332A] pb-3">
                <h2 className="font-display text-xl font-extrabold text-[#FFF9EE]">
                  Host a Sponsored Cup
                </h2>
                <button
                  type="button"
                  onClick={() => setShowHostDrawer(false)}
                  aria-label="Close sponsor drawer"
                  className="btn-game btn-game-slate flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl p-1.5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4">
                <p className="text-xs leading-relaxed text-[#D7C9B5]">
                  Sponsors fund the entire USDC prize pool on Base into the non-custodial PasaEscrow
                  contract. Players always enter 100% free and compete strictly under Sabha Diceless
                  pure strategy.
                </p>

                <label className="flex flex-col gap-1 text-xs font-bold text-[#C2B5A2]">
                  <span>Tournament Title</span>
                  <input
                    type="text"
                    required
                    value={hostTitle}
                    onChange={(e) => setHostTitle(e.target.value)}
                    placeholder="e.g. Chola Grand Sabha Invitational"
                    maxLength={80}
                    className="min-h-[44px] rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3 py-2 text-sm text-[#FFF9EE]"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs font-bold text-[#C2B5A2]">
                    <span>Bracket Format</span>
                    <select
                      value={hostMode}
                      onChange={(e) => {
                        const nextMode = e.target.value as TournamentMode
                        setHostMode(nextMode)
                        setHostMaxParticipants(8)
                        setHostSplitPreset(nextMode === '2v2_alliance' ? 'team_50_50' : 'top4')
                      }}
                      className="min-h-[44px] rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3 py-2 text-sm text-[#FFF9EE]"
                    >
                      <option value="2v2_alliance">2v2 Alliance (Teams)</option>
                      <option value="4p_rapid">4P Rapid FFA</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-bold text-[#C2B5A2]">
                    <span>Player Capacity</span>
                    <select
                      value={hostMaxParticipants}
                      onChange={(e) => setHostMaxParticipants(Number(e.target.value))}
                      className="min-h-[44px] rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3 py-2 text-sm text-[#FFF9EE]"
                    >
                      {hostMode === '2v2_alliance' ? (
                        <>
                          <option value={8}>8 Players (4 Teams)</option>
                          <option value={4}>4 Players (2 Teams)</option>
                        </>
                      ) : (
                        <>
                          <option value={4}>4 Players (Direct Final)</option>
                          <option value={8}>8 Players (Semis + Final)</option>
                          <option value={16}>16 Players (QF + SF + Final)</option>
                        </>
                      )}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs font-bold text-[#C2B5A2]">
                    <span>Prize Pool (Base USDC)</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={hostPrizeUsdc}
                      onChange={(e) => setHostPrizeUsdc(e.target.value)}
                      className="min-h-[44px] rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3 py-2 font-mono text-sm text-[#FFD35A]"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-bold text-[#C2B5A2]">
                    <span>Refund Expiry Window</span>
                    <select
                      value={hostExpiryDays}
                      onChange={(e) => setHostExpiryDays(Number(e.target.value))}
                      className="min-h-[44px] rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3 py-2 text-sm text-[#FFF9EE]"
                    >
                      <option value={7}>7 Days</option>
                      <option value={14}>14 Days</option>
                      <option value={30}>30 Days</option>
                    </select>
                  </label>
                </div>

                <label className="flex flex-col gap-1 text-xs font-bold text-[#C2B5A2]">
                  <span>Payout Split Preset</span>
                  <select
                    value={hostSplitPreset}
                    onChange={(e) =>
                      setHostSplitPreset(e.target.value as 'team_50_50' | 'top4' | 'top2')
                    }
                    className="min-h-[44px] rounded-xl border-2 border-[#3E332A] bg-[#16120F] px-3 py-2 text-sm text-[#FFF9EE]"
                  >
                    <option value="team_50_50">Winning Team Equal (50% / 50%)</option>
                    <option value="top2">Top 2 Places (65% / 35%)</option>
                    <option value="top4">Top 4 Finalists (50% / 30% / 10% / 10%)</option>
                  </select>
                </label>

                <div className="rounded-xl border border-[#3E332A] bg-[#16120F] p-3 text-xs text-[#C2B5A2]">
                  <div className="flex items-center justify-between">
                    <span>Rule Engine Lock</span>
                    <span className="font-extrabold text-[#2EB374]">Sabha Diceless (Required)</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between">
                    <span>Community Escrow Fee (Paid on 1st Claim)</span>
                    <span className="font-mono font-extrabold tabular-nums text-[#FFD35A]">
                      10%
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 border-t border-[#3E332A] pt-4">
                  <GameButton
                    variant="slate"
                    size="md"
                    onClick={() => setShowHostDrawer(false)}
                  >
                    Cancel
                  </GameButton>
                  <GameButton variant="gold" size="md" type="submit" disabled={busyAction === 'host'}>
                    {busyAction === 'host'
                      ? 'Locking USDC on Base…'
                      : 'Approve & Fund Escrow on Base'}
                  </GameButton>
                </div>
              </div>
            </form>
          </GameSlab>
        </div>
      )}
    </main>
  )
}
