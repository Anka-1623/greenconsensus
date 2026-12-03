// Records ledger blocks on Avalanche Fuji by itself: nobody presses anything. It runs for as long as the page is
// open, whichever view is shown. Blocks already listed when the page opens (the past ones) go first.
import { createContext, useEffect, useRef, useState } from 'react'
import { apiFetch } from '../session'
import { FUJI, MAX_BLOCKS } from './deployment'
import type { Writer } from './client'

/** How often the page looks for new blocks. */
const LOOK_MS = 2000
/** At least this long between two writes, so that blocks are grouped into one transaction. */
const WRITE_EVERY_MS = 10_000
/** After a failure (network, rate limit, two writers at once), plus a random part so tabs drift apart. */
const RETRY_MS = 15_000

export interface FujiState {
  /** null until the deployment has said whether it can write. */
  writer: Writer | null
  address: string
  deployed: boolean
  /** hash → unix time on Fuji (0 = asked, not there). Missing = not asked yet. */
  times: Record<string, number>
  /** Blocks being written right now. */
  writing: number
  lastTx: string | null
  error: string | null
}

const INITIAL: FujiState = { writer: null, address: FUJI.address, deployed: FUJI.address !== '', times: {}, writing: 0, lastTx: null, error: null }

export const FujiContext = createContext<FujiState>(INITIAL)

type Block = { height: number; hash: string }

export function useAutoAnchor(height: number | undefined): FujiState {
  const [state, setState] = useState<FujiState>(INITIAL)
  const latest = useRef(height)
  useEffect(() => {
    latest.current = height
  })
  const started = height !== undefined

  useEffect(() => {
    if (!started) return
    let stopped = false
    let timer: number | undefined
    let blocks: Block[] = []
    let seen: number | undefined
    let writer: Writer | null = null
    let nextStatus = 0
    let nextWrite = 0
    const times: Record<string, number> = {}
    const patch = (p: Partial<FujiState>) => {
      if (!stopped) setState((old) => ({ ...old, ...p }))
    }

    const step = async () => {
      const client = await import('./client')
      if (!client.DEPLOYED) return patch({ deployed: false })
      if (document.hidden) return

      if (!writer?.enabled && Date.now() >= nextStatus) {
        writer = await client.writerStatus()
        nextStatus = Date.now() + 60_000
        patch({ writer, address: client.ADDRESS, deployed: true })
      }

      const h = latest.current
      const fresh = h !== seen
      if (fresh) {
        const d = (await (await apiFetch('/api/ledger')).json()) as { blocks: Block[] }
        blocks = d.blocks.map((b) => ({ height: b.height, hash: b.hash }))
        seen = h
      }

      // A recorded hash stays recorded, so only the others are asked about.
      const ask = blocks.filter((b) => !times[b.hash]).map((b) => b.hash)
      const due = Date.now() >= nextWrite
      if (ask.length === 0 || (!fresh && !due)) return
      const got = await client.anchoredTimes(ask)
      ask.forEach((hash, i) => (times[hash] = got[i]))
      patch({ times: { ...times } })

      // Where writing is off, still look now and then: another visitor may have recorded the same blocks.
      if (!writer?.enabled) nextWrite = Date.now() + WRITE_EVERY_MS
      if (!writer?.enabled || !due || stopped) return
      // Oldest first; the list from the engine is newest first.
      const missing = blocks.filter((b) => times[b.hash] === 0).reverse()
      if (missing.length === 0) return patch({ error: null })
      const batch = missing.slice(0, MAX_BLOCKS)
      nextWrite = Date.now() + WRITE_EVERY_MS
      patch({ writing: batch.length })
      const r = await client.writeBlocks(batch)
      const after = await client.anchoredTimes(batch.map((b) => b.hash))
      batch.forEach((b, i) => (times[b.hash] = after[i]))
      // More than one transaction's worth was waiting: carry on at once.
      if (missing.length > batch.length) nextWrite = 0
      patch({ times: { ...times }, writing: 0, error: null, ...(r.txHash ? { lastTx: r.txHash } : {}) })
    }

    const loop = async () => {
      let wait = LOOK_MS
      try {
        await step()
      } catch (e) {
        console.error('Fuji:', e)
        wait = RETRY_MS + Math.random() * 5000
        nextWrite = 0
        // A refusal carries the server's own sentence; anything else is the chain or the network not answering.
        const text = e instanceof Error && e.name === 'WriteError' ? e.message : 'Fuji’ye şu an ulaşılamıyor.'
        patch({ writing: 0, error: text })
      }
      if (!stopped) timer = window.setTimeout(loop, wait)
    }
    loop()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [started])

  return state
}
