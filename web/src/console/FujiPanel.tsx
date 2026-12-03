// Ledger page: which of the listed blocks are recorded on Avalanche Fuji, and the button that records them.
import { useEffect, useRef, useState } from 'react'
import { EXPLORER, FUJI, MAX_BLOCKS } from '../fuji/deployment'
import type { Writer } from '../fuji/client'
import { short } from '../format'

type Client = typeof import('../fuji/client')
type Block = { height: number; hash: string }

const REFRESH_MS = 4000

export function useFuji(blocks: Block[]) {
  const [client, setClient] = useState<Client | null>(null)
  const [writer, setWriter] = useState<Writer | null>(null)
  /** hash → unix time on Fuji (0 = asked, not there). Missing = not asked yet. */
  const [times, setTimes] = useState<Record<string, number>>({})
  const [offline, setOffline] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string; txHash?: string | null } | null>(null)
  // The refresh timer reads the current list and answers through these.
  const latest = useRef(blocks)
  const known = useRef(times)
  useEffect(() => {
    latest.current = blocks
    known.current = times
  })

  useEffect(() => {
    import('../fuji/client')
      .then((c) => {
        setClient(c)
        if (c.DEPLOYED) c.writerStatus().then(setWriter)
      })
      .catch(() => setOffline(true))
  }, [])

  const refresh = async (c: Client) => {
    // A recorded hash stays recorded, so only the others are asked again (someone else may have written them).
    const ask = latest.current.map((b) => b.hash).filter((h) => !known.current[h])
    if (ask.length === 0) return
    try {
      const got = await c.anchoredTimes(ask)
      setTimes((old) => ({ ...old, ...Object.fromEntries(ask.map((h, i) => [h, got[i]])) }))
      setOffline(false)
    } catch (e) {
      console.error('Fuji okunamadı:', e)
      setOffline(true)
    }
  }

  const listed = blocks.length > 0
  useEffect(() => {
    if (!client?.DEPLOYED || !listed) return
    refresh(client)
    const timer = window.setInterval(() => {
      if (!document.hidden) refresh(client)
    }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [client, listed])

  const onChain = blocks.filter((b) => times[b.hash] > 0).length
  // Every listed block known to be missing, past ones included. The list is newest first.
  const pending = blocks.filter((b) => times[b.hash] === 0)

  const write = async () => {
    if (!client || pending.length === 0) return
    setBusy(true)
    setResult(null)
    const oldestFirst = pending.map((b) => ({ height: b.height, hash: b.hash })).reverse()
    let written = 0
    let txHash: string | null = null
    try {
      // One transaction per MAX_BLOCKS, oldest first.
      for (let i = 0; i < oldestFirst.length; i += MAX_BLOCKS) {
        const r = await client.writeBlocks(oldestFirst.slice(i, i + MAX_BLOCKS))
        written += r.written
        txHash = r.txHash ?? txHash
      }
      setResult({ ok: true, txHash, text: written ? `${written} blok Fuji’ye yazıldı.` : 'Bu bloklar zaten zincirdeydi.' })
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'Yazılamadı.'
      setResult({ ok: false, txHash, text: written ? `${written} blok yazıldı, kalanı yazılamadı: ${reason}` : reason })
    } finally {
      await refresh(client)
      setBusy(false)
    }
  }

  return { client, writer, times, offline, busy, result, onChain, pending, total: blocks.length, write }
}

export function FujiPanel({ fuji }: { fuji: ReturnType<typeof useFuji> }) {
  const { client, writer, offline, busy, result, onChain, pending, total, write } = fuji
  const address = client?.ADDRESS ?? FUJI.address
  const deployed = client?.DEPLOYED ?? false
  const label = busy ? 'Yazılıyor…' : pending.length ? `Fuji’ye yaz (${pending.length} blok)` : onChain && onChain === total ? 'Hepsi zincirde' : 'Fuji’ye yaz'
  return (
    <div className="panel" style={{ flex: 'none' }}>
      <div className="h">
        <span>Avalanche Fuji · test ağı</span>
        {deployed && <a style={{ color: 'var(--blue)', textTransform: 'none', letterSpacing: 0 }} href={`${EXPLORER}/address/${address}`} target="_blank" rel="noreferrer">sözleşme {short(address)} ↗</a>}
      </div>
      <div className="ctrl" style={{ margin: '8px 0 0', justifyContent: 'flex-start', gap: 10 }}>
        <button className="btn primary" disabled={!writer?.enabled || busy || pending.length === 0} onClick={write}>{label}</button>
        {deployed && <span style={{ fontSize: 12 }}>listedeki {total} bloktan <b>{onChain}</b> tanesi zincirde</span>}
        {result && <span className={result.ok ? 'ok' : 'rd'} style={{ fontSize: 12 }} role="status">{result.ok ? '✓' : '✗'} {result.text}</span>}
        {result?.txHash && <a style={{ fontSize: 12, color: 'var(--blue)' }} href={`${EXPLORER}/tx/${result.txHash}`} target="_blank" rel="noreferrer">işlem {short(result.txHash)} ↗</a>}
      </div>
      <div className="note" style={{ marginTop: 8 }}>
        {client && !deployed && <>Sözleşme henüz Fuji’ye kurulmadı. </>}
        {offline && <>Fuji’ye şu an ulaşılamıyor. </>}
        {writer && !writer.enabled && <>{writer.reason} </>}
        Zincire yalnız bloğun SHA-256 özeti yazılır, hane verisi gitmez. Buradaki bloklar Avalanche bloğu olmaz ve konsensüs
        deneyimiz Fuji’de koşmaz; “zincirde” demek, özetin o saatten beri değişmeden orada durduğu demektir. Test ağıdır.
      </div>
    </div>
  )
}
