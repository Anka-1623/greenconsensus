// Ledger page: what has been recorded on Avalanche Fuji. Writing happens by itself (`fuji/useAutoAnchor`).
import { useContext } from 'react'
import { EXPLORER } from '../fuji/deployment'
import { FujiContext } from '../fuji/useAutoAnchor'
import { short } from '../format'

export function FujiPanel({ blocks }: { blocks: { hash: string }[] }) {
  const { writer, address, deployed, times, writing, lastTx, error } = useContext(FujiContext)
  const onChain = blocks.filter((b) => times[b.hash] > 0).length
  const waiting = blocks.length - onChain
  const status = error
    ? { cls: 'rd', text: `✗ ${error} Kendiliğinden yeniden denenecek.` }
    : !writer?.enabled
      ? null
      : writing
        ? { cls: 'mu', text: `${writing} blok yazılıyor…` }
        : waiting
          ? { cls: 'mu', text: `${waiting} blok sırada` }
          : { cls: 'ok', text: '✓ Hepsi zincirde' }
  return (
    <div className="panel" style={{ flex: 'none' }}>
      <div className="h">
        <span>Avalanche Fuji · test ağı{writer?.enabled ? ' · otomatik yazılıyor' : ''}</span>
        {deployed && <a style={{ color: 'var(--blue)', textTransform: 'none', letterSpacing: 0 }} href={`${EXPLORER}/address/${address}`} target="_blank" rel="noreferrer">sözleşme {short(address)} ↗</a>}
      </div>
      <div className="ctrl" style={{ margin: '8px 0 0', justifyContent: 'flex-start', gap: 10 }}>
        {deployed && <span style={{ fontSize: 12 }}>listedeki {blocks.length} bloktan <b>{onChain}</b> tanesi zincirde</span>}
        {status && <span className={status.cls} style={{ fontSize: 12 }} role="status">{status.text}</span>}
        {lastTx && <a style={{ fontSize: 12, color: 'var(--blue)' }} href={`${EXPLORER}/tx/${lastTx}`} target="_blank" rel="noreferrer">son işlem {short(lastTx)} ↗</a>}
      </div>
      <div className="note" style={{ marginTop: 8 }}>
        {!deployed && <>Sözleşme henüz Fuji’ye kurulmadı. </>}
        {writer && !writer.enabled && <>{writer.reason} </>}
        Zincire yalnız bloğun SHA-256 özeti yazılır, hane verisi gitmez. Buradaki bloklar Avalanche bloğu olmaz ve konsensüs
        deneyimiz Fuji’de koşmaz; “zincirde” demek, özetin o saatten beri değişmeden orada durduğu demektir. Test ağıdır.
      </div>
    </div>
  )
}
