import { parseAbi } from 'viem'

export const BASE_MAINNET_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as const
export const BASE_SEPOLIA_USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e' as const

export const PASA_ESCROW_ABI = parseAbi([
  'function usdc() view returns (address)',
  'function oracleSigner() view returns (address)',
  'function platformTreasury() view returns (address)',
  'function platformFeeBps() view returns (uint16)',
  'function slotClaimed(bytes32 cupId, uint256 slotIndex) view returns (bool)',
  'function getCup(bytes32 cupId) view returns (address sponsor, uint256 totalPrize, uint256 expiryTimestamp, uint16 appliedFeeBps, bool feePaid, bool hasAnyClaim, bool refunded, bytes32 finalTranscriptHash, uint16[] payoutBps)',
  'function createCup(bytes32 cupId, uint256 totalPrize, uint256 expiryTimestamp, uint16[] payoutBps, bool isPlatformSponsored)',
  'function claimPrize(bytes32 cupId, uint256 slotIndex, address[] winners, bytes32 finalTranscriptHash, bytes oracleSignature)',
  'function refundSponsor(bytes32 cupId)',
  'event CupCreated(bytes32 indexed cupId, address indexed sponsor, uint256 totalPrize, uint256 expiryTimestamp, uint16 appliedFeeBps, uint16[] payoutBps)',
  'event PrizeClaimed(bytes32 indexed cupId, uint256 indexed slotIndex, address indexed winner, uint256 amount, bytes32 finalTranscriptHash)',
  'event CupRefunded(bytes32 indexed cupId, address indexed sponsor, uint256 amount)',
])

export const ERC20_ESCROW_ABI = parseAbi([
  'function approve(address spender, uint256 value) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function balanceOf(address account) view returns (uint256)',
])

export const SETTLE_CUP_EIP712_TYPES = {
  SettleCup: [
    { name: 'cupId', type: 'bytes32' },
    { name: 'winners', type: 'address[]' },
    { name: 'finalTranscriptHash', type: 'bytes32' },
  ],
} as const

export function getActiveBaseChainId(raw?: string | number): 8453 | 84532 {
  return Number(raw) === 84532 ? 84532 : 8453
}

export function getBaseExplorerTxUrl(txHash: string, chainId: number): string {
  const host = chainId === 84532 ? 'https://sepolia.basescan.org' : 'https://basescan.org'
  return `${host}/tx/${txHash}`
}

export function getBaseExplorerAddressUrl(address: string, chainId: number): string {
  const host = chainId === 84532 ? 'https://sepolia.basescan.org' : 'https://basescan.org'
  return `${host}/address/${address}`
}

export function getUsdcAddressForChain(chainId: number, envOverride?: string): `0x${string}` {
  if (envOverride && /^0x[0-9a-fA-F]{40}$/.test(envOverride)) {
    return envOverride as `0x${string}`
  }
  return chainId === 84532 ? BASE_SEPOLIA_USDC : BASE_MAINNET_USDC
}
