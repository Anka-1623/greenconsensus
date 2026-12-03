// Browser side of the Fuji record. Reads go straight to the public RPC, so "zincirde" does not rest on our
// own server's word; writes go through `/api/fuji`, which holds the key. Loaded on demand (`useAutoAnchor`).
import { createPublicClient, defineChain, http, isAddress, type Hex } from 'viem'
import { ledgerAbi } from './abi'
import { FUJI } from './deployment'

// Defined here: `viem/chains` drags every chain definition (and a Node-only module) into the browser build.
const fuji = defineChain({
  id: 43113,
  name: 'Avalanche Fuji',
  nativeCurrency: { name: 'Avalanche', symbol: 'AVAX', decimals: 18 },
  rpcUrls: { default: { http: ['https://api.avax-test.network/ext/bc/C/rpc'] } },
})
// The overrides exist for testing against a local chain.
export const ADDRESS: string = import.meta.env.VITE_FUJI_ADDRESS || FUJI.address
export const DEPLOYED = isAddress(ADDRESS)
const chain = createPublicClient({ chain: fuji, transport: http(import.meta.env.VITE_FUJI_RPC || undefined) })

/** For each ledger hash (64 hex), the unix time Fuji first recorded it; 0 = not on chain. */
export async function anchoredTimes(hashes: string[]): Promise<number[]> {
  const times = await chain.readContract({
    address: ADDRESS as Hex,
    abi: ledgerAbi,
    functionName: 'anchoredAtMany',
    args: [hashes.map((h) => `0x${h}` as Hex)],
  })
  return times.map(Number)
}

export interface Writer { enabled: boolean; reason?: string }

export async function writerStatus(): Promise<Writer> {
  const off = { enabled: false, reason: 'Bu kurulumda Fuji’ye yazma yok (yalnız Vercel kurulumunda).' }
  try {
    const r = await fetch('/api/fuji')
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) return off
    return (await r.json()) as Writer
  } catch {
    return off
  }
}

/** The server refused to write; the message is meant for the user. */
export class WriteError extends Error {
  override name = 'WriteError'
}

export async function writeBlocks(blocks: { height: number; hash: string }[]): Promise<{ written: number; txHash: string | null }> {
  const r = await fetch('/api/fuji', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ blocks }) })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new WriteError(body.error ?? `İstek başarısız (${r.status}).`)
  return body
}
