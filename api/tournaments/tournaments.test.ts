import { describe, expect, it } from 'vitest'
import { encodeEventTopics, encodeAbiParameters, parseAbiParameters, verifyTypedData, type Address, type Hex } from 'viem'
import {
  InMemoryTournamentDb,
  registerPlayerInTournament,
} from '../_lib/tournamentBackend.ts'
import { processAttestCup } from './attest.ts'
import { processRegisterSponsoredCup } from './register-cup.ts'
import { processConfirmClaim } from './confirm-claim.ts'
import { PASA_ESCROW_ABI, SETTLE_CUP_EIP712_TYPES } from '../../src/utils/pasaEscrow.ts'

const TEST_ESCROW = '0x5FbDB2315678afecb367f032d93F642f64180aa3' as Address
const TEST_ORACLE_PK = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'
const TEST_ORACLE_ADDR = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as Address
const TEST_SECRET = 'super-secret-oracle-token-123'

describe('Phase 3 Tournament Escrow & EIP-712 Backend', () => {
  it('rejects attest without timing-safe matching INTERNAL_ORACLE_SECRET', async () => {
    const db = new InMemoryTournamentDb(true)
    const res = await processAttestCup({
      secretHeader: 'wrong-secret',
      body: {
        tournamentId: '11111111-1111-4111-8111-111111111111',
        finalTranscriptHash: '0x' + 'aa'.repeat(32),
        winners: [
          '0x1111111111111111111111111111111111111111',
          '0x2222222222222222222222222222222222222222',
        ],
      },
      db,
      env: {
        INTERNAL_ORACLE_SECRET: TEST_SECRET,
        ORACLE_PRIVATE_KEY: TEST_ORACLE_PK,
        PASA_ESCROW_ADDRESS: TEST_ESCROW,
        VITE_BASE_CHAIN_ID: '8453',
      },
    })
    expect(res.status).toBe(401)
  })

  it('signs valid EIP-712 SettleCup attestation recoverable via viem verifyTypedData', async () => {
    const db = new InMemoryTournamentDb(true)
    const winners: Address[] = [
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
    ]
    const transcriptHash = ('0x' + 'cc'.repeat(32)) as Hex

    const res = await processAttestCup({
      secretHeader: TEST_SECRET,
      body: {
        tournamentId: '11111111-1111-4111-8111-111111111111',
        finalTranscriptHash: transcriptHash,
        winners,
      },
      db,
      env: {
        INTERNAL_ORACLE_SECRET: TEST_SECRET,
        ORACLE_PRIVATE_KEY: TEST_ORACLE_PK,
        PASA_ESCROW_ADDRESS: TEST_ESCROW,
        VITE_BASE_CHAIN_ID: '8453',
      },
    })

    expect(res.status).toBe(200)
    const sig = res.payload.signature as Hex
    const cupId = res.payload.cupId as Hex
    const valid = await verifyTypedData({
      address: TEST_ORACLE_ADDR,
      domain: {
        name: 'PasaEscrow',
        version: '1',
        chainId: 8453,
        verifyingContract: TEST_ESCROW,
      },
      types: SETTLE_CUP_EIP712_TYPES,
      primaryType: 'SettleCup',
      message: {
        cupId,
        winners,
        finalTranscriptHash: transcriptHash,
      },
      signature: sig,
    })
    expect(valid).toBe(true)
  })

  it('enforces sabha_diceless and validates CupCreated Base receipt before registering sponsored cup', async () => {
    const db = new InMemoryTournamentDb(true)
    const cupId = ('0x' + '99'.repeat(32)) as Hex
    const sponsor = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as Address

    // 1. Rejects classic_dice on funded cup
    const badRule = await processRegisterSponsoredCup({
      authHeader: 'Bearer local:sponsor-1',
      body: {
        txHash: '0x' + 'ab'.repeat(32),
        title: 'Dice Cup Attempt',
        mode: '4p_rapid',
        ruleEngine: 'classic_dice',
      },
      db,
      env: { PASA_ESCROW_ADDRESS: TEST_ESCROW },
    })
    expect(badRule.status).toBe(400)

    // 2. Accepts valid CupCreated event receipt
    const topics = encodeEventTopics({
      abi: PASA_ESCROW_ABI,
      eventName: 'CupCreated',
      args: { cupId, sponsor },
    })
    const data = encodeAbiParameters(
      parseAbiParameters('uint256 totalPrize, uint256 expiryTimestamp, uint16 appliedFeeBps, uint16[] payoutBps'),
      [100_000_000n, BigInt(Math.floor(Date.now() / 1000) + 86400), 1000, [5000, 3000, 1000, 1000]],
    )

    const ok = await processRegisterSponsoredCup({
      authHeader: 'Bearer local:sponsor-1',
      body: {
        txHash: '0x' + 'de'.repeat(32),
        title: 'Chola Masters Cup',
        mode: '4p_rapid',
        ruleEngine: 'sabha_diceless',
        maxParticipants: 8,
      },
      db,
      env: { PASA_ESCROW_ADDRESS: TEST_ESCROW },
      getReceipt: async () => ({
        status: 'success',
        logs: [
          {
            address: TEST_ESCROW,
            topics: topics as [Hex, ...Hex[]],
            data,
            blockHash: ('0x' + '00'.repeat(32)) as Hex,
            blockNumber: 1n,
            logIndex: 0,
            transactionHash: ('0x' + 'de'.repeat(32)) as Hex,
            transactionIndex: 0,
            removed: false,
          },
        ],
      }),
    })
    expect(ok.status).toBe(200)
    const created = ok.payload.tournament as { id: string; status: string; total_prize_usdc: number }
    expect(created.status).toBe('registration')
    expect(created.total_prize_usdc).toBe(100_000_000)
  })

  it('auto-spawns Round 1 bracket rooms on filling registration and verifies PrizeClaimed slots', async () => {
    const db = new InMemoryTournamentDb(true)
    const spawned: string[] = []

    // Weekly Sabha Cup starts with 6/8 entries; add 7th and 8th players for free
    const r7 = await registerPlayerInTournament({
      tournamentId: '11111111-1111-4111-8111-111111111111',
      userId: 'player-7',
      username: 'Harsha',
      walletAddress: '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa',
      db,
      onSpawnMatch: (m) => spawned.push(m.roomCode),
    })
    expect(r7.status).toBe(200)
    expect(spawned.length).toBe(0)

    const r8 = await registerPlayerInTournament({
      tournamentId: '11111111-1111-4111-8111-111111111111',
      userId: 'player-8',
      username: 'Nandini',
      walletAddress: '0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB',
      db,
      onSpawnMatch: (m) => spawned.push(m.roomCode),
    })
    expect(r8.status).toBe(200)
    expect(spawned.length).toBe(2)

    // Verify confirm-claim updates claimed_slots on Vikramaditya Invitational (slot 1 already claimed)
    const invId = '22222222-2222-4222-8222-222222222222'
    const inv = (await db.getTournament(invId))!.tournament
    const winner0 = inv.winners_roster![0].walletAddress as Address
    const topics = encodeEventTopics({
      abi: PASA_ESCROW_ABI,
      eventName: 'PrizeClaimed',
      args: {
        cupId: inv.cup_id_bytes32 as Hex,
        slotIndex: 0n,
        winner: winner0,
      },
    })
    const data = encodeAbiParameters(
      parseAbiParameters('uint256 amount, bytes32 finalTranscriptHash'),
      [45_000_000n, inv.final_transcript_hash as Hex],
    )

    const claimRes = await processConfirmClaim({
      body: {
        tournamentId: invId,
        slotIndex: 0,
        txHash: '0x' + 'fa'.repeat(32),
      },
      db,
      env: { PASA_ESCROW_ADDRESS: TEST_ESCROW },
      getReceipt: async () => ({
        status: 'success',
        logs: [
          {
            address: TEST_ESCROW,
            topics: topics as [Hex, ...Hex[]],
            data,
            blockHash: ('0x' + '00'.repeat(32)) as Hex,
            blockNumber: 2n,
            logIndex: 0,
            transactionHash: ('0x' + 'fa'.repeat(32)) as Hex,
            transactionIndex: 0,
            removed: false,
          },
        ],
      }),
    })
    expect(claimRes.status).toBe(200)
    expect(claimRes.payload.claimedSlots).toEqual([0, 1])
  })
})
