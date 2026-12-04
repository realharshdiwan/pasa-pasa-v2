import { createConfig, http } from 'wagmi'
import { base, baseSepolia } from 'wagmi/chains'
import { coinbaseWallet, injected } from 'wagmi/connectors'

const sepoliaRpc =
  (import.meta.env.VITE_BASE_RPC_URL as string | undefined) || 'https://sepolia.base.org'
const mainnetRpc =
  (import.meta.env.VITE_BASE_RPC_URL as string | undefined) || 'https://mainnet.base.org'

export const wagmiConfig = createConfig({
  chains: [base, baseSepolia],
  connectors: [
    coinbaseWallet({
      appName: 'Pasa',
      preference: { options: 'all' },
    }),
    injected(),
  ],
  transports: {
    [base.id]: http(Number(import.meta.env.VITE_BASE_CHAIN_ID) === 8453 ? mainnetRpc : 'https://mainnet.base.org'),
    [baseSepolia.id]: http(Number(import.meta.env.VITE_BASE_CHAIN_ID) === 84532 ? sepoliaRpc : 'https://sepolia.base.org'),
  },
})
