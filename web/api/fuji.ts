// Vercel Function `/api/fuji`: the only place that holds the writer key.
//
//   GET  → can this deployment write? { enabled, reason? }
//   POST → { blocks: [{ height, hash }] } records the hashes not yet on chain in one transaction.
//
// Every open page calls POST by itself, and anyone else can too. That is accepted on purpose: the key is a throwaway that only
// holds test-network AVAX, recorded hashes cannot be overwritten, and junk hashes do not affect how real
// ones verify. The limits below keep one request, and one instance, small.
//
// Environment: FUJI_WRITER_KEY (secret). FUJI_RPC_URL and FUJI_LEDGER_ADDRESS override the defaults (tests).
import { BaseError, createPublicClient, createWalletClient, http, isAddress, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { avalancheFuji } from 'viem/chains'
import { ledgerAbi } from '../src/fuji/abi.js'
import { FUJI, MAX_BLOCKS } from '../src/fuji/deployment.js'

const MAX_BODY = 20_000
const MAX_TX_PER_MINUTE = 60

type Item = { height: number; hash: string }

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

function setup() {
  const address = process.env.FUJI_LEDGER_ADDRESS || FUJI.address
  const key = process.env.FUJI_WRITER_KEY?.trim()
  if (!isAddress(address)) return { reason: 'Sözleşme henüz Fuji’ye kurulmadı.' }
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) return { reason: 'Bu kurulumda yazıcı anahtarı tanımlı değil.' }
  const transport = http(process.env.FUJI_RPC_URL || undefined)
  const account = privateKeyToAccount(key as Hex)
  return {
    address: address as Hex,
    account,
    pub: createPublicClient({ chain: avalancheFuji, transport }),
    wallet: createWalletClient({ account, chain: avalancheFuji, transport }),
  }
}

function parse(text: string): Item[] | null {
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return null
  }
  const blocks = (body as { blocks?: unknown } | null)?.blocks
  if (!Array.isArray(blocks) || blocks.length < 1 || blocks.length > MAX_BLOCKS) return null
  const seen = new Map<string, Item>()
  for (const b of blocks as Item[]) {
    if (!b || !Number.isSafeInteger(b.height) || b.height < 1 || typeof b.hash !== 'string' || !/^[0-9a-f]{64}$/.test(b.hash)) return null
    seen.set(b.hash, { height: b.height, hash: b.hash })
  }
  return [...seen.values()]
}

// One transaction at a time per instance, so two requests never pick the same nonce.
let queue: Promise<unknown> = Promise.resolve()
let sent: number[] = []

async function write(s: Exclude<ReturnType<typeof setup>, { reason: string }>, items: Item[]) {
  const hashes = items.map((b) => `0x${b.hash}` as Hex)
  const times = await s.pub.readContract({ address: s.address, abi: ledgerAbi, functionName: 'anchoredAtMany', args: [hashes] })
  const pending = items.filter((_, i) => times[i] === 0n)
  if (pending.length === 0) return json(200, { written: 0, txHash: null })

  const now = Date.now()
  sent = sent.filter((t) => now - t < 60_000)
  if (sent.length >= MAX_TX_PER_MINUTE) return json(429, { error: 'Çok sık yazma isteği; bir dakika sonra yeniden deneyin.' })
  sent.push(now)

  const txHash = await s.wallet.writeContract({
    address: s.address,
    abi: ledgerAbi,
    functionName: 'anchor',
    args: [pending.map((b) => `0x${b.hash}` as Hex), pending.map((b) => BigInt(b.height))],
  })
  const receipt = await s.pub.waitForTransactionReceipt({ hash: txHash, timeout: 45_000 })
  if (receipt.status !== 'success') return json(502, { error: 'Fuji işlemi geri çevrildi.', txHash })
  return json(200, { written: pending.length, txHash })
}

function failure(e: unknown) {
  console.error(e)
  const text = e instanceof BaseError ? `${e.shortMessage} ${e.details ?? ''}` : ''
  if (/insufficient funds|exceeds the balance/i.test(text)) return json(503, { error: 'Yazıcı cüzdanda test AVAX kalmadı.' })
  if (/NotWriter/.test(String(e))) return json(503, { error: 'Bu anahtarın sözleşmeye yazma yetkisi yok.' })
  return json(502, { error: 'Fuji’ye yazılamadı; biraz sonra yeniden deneyin.' })
}

function hostOf(origin: string) {
  try {
    return new URL(origin).host
  } catch {
    return null
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'GET') {
      const s = setup()
      return json(200, 'reason' in s ? { enabled: false, reason: s.reason } : { enabled: true })
    }
    if (request.method !== 'POST') return json(405, { error: 'GET ya da POST' })

    // Browsers send Origin: another site must not make its visitors write here.
    const origin = request.headers.get('origin')
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
    if (origin && hostOf(origin) !== host) return json(403, { error: 'Başka kaynaktan istek kabul edilmiyor.' })
    if (!request.headers.get('content-type')?.startsWith('application/json')) return json(415, { error: 'application/json gerekli' })

    const s = setup()
    if ('reason' in s) return json(503, { error: s.reason })
    const text = await request.text()
    const items = text.length <= MAX_BODY ? parse(text) : null
    if (!items) return json(400, { error: `1–${MAX_BLOCKS} blok gerekli: { height, hash (64 hex) }` })

    const run = queue.then(() => write(s, items)).catch(failure)
    queue = run
    return run
  },
}
