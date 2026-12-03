// "Araştırma özeti": problem, solution, the research question, the promise-vs-evidence table,
// CO2 method (EU region) and the references. Everything comes from the Rust engine (/api/project),
// the same source the PDF reports use, so screen and PDF can never disagree.
import { useEffect, useState, type ReactNode } from 'react'
import { n } from '../format'
import type { Project, ProjectItem } from '../types'
import { Panel } from './views'
import type { ViewId } from './Console'
import { apiFetch, openReport } from '../session'
import { ValidationPanel } from './ValidationPanel'

const TAG: Record<string, string> = { 'kaynaklı': 'src', 'hesaplandı': 'calc', 'ölçüldü': 'meas', model: 'mdl', 'varsayım': 'asm' }
const STATUS: Record<string, [string, string]> = {
  ok: ['karşılandı', 'ok'],
  tradeoff: ['karşılandı · bedeli var', 'trade'],
  partial: ['kısmen', 'trade'],
  unmeasured: ['ölçülemedi', 'bad'],
  pending: ['ölçülmedi', 'pend'],
  fail: ['karşılanmadı', 'bad'],
}
const VERDICT_TITLE: Record<string, string> = {
  supported: 'Cevap · destekleniyor',
  partial: 'Cevap · kısmen destekleniyor',
  pending: 'Cevap · henüz verilemez',
  not_supported: 'Cevap · kanıtlanamadı',
}

function useProject() {
  const [p, setP] = useState<Project | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let alive = true
    const load = () =>
      apiFetch('/api/project')
        .then((r) => r.json())
        .then((d: Project) => alive && (setP(d), setErr(false)))
        .catch(() => alive && setErr(true))
    load()
    const id = window.setInterval(load, 3000)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [])
  return { p, err }
}

function Claims({ items }: { items: ProjectItem[] }) {
  return (
    <div className="claims">
      {items.map((c) => (
        <div key={c.id} className="claim">
          <div className="meta">
            <span className="cid">{c.id}</span>
            <span className={`pill ${TAG[c.tag] ?? 'pend'}`}>{c.tag}</span>
            {c.refs.map((r) => (
              <a key={r} className="refchip" href={`#ref-${r}`}>{r}</a>
            ))}
          </div>
          {c.text}
        </div>
      ))}
    </div>
  )
}

export function ProjectView({ top, go }: { top: ReactNode; go: (v: ViewId) => void }) {
  const { p, err } = useProject()
  if (!p)
    return (
      <main className="main scroll">
        {top}
        <div className="note">{err ? 'Motora ulaşılamadı.' : 'Yükleniyor…'}</div>
      </main>
    )
  return (
    <main className="main scroll">
      {top}
      <Panel
        title="Araştırma sorusu"
        right={
          <span style={{ display: 'flex', gap: 6 }}>
            <button className="btn" onClick={() => go('consensus')}>Deneyi çalıştır ›</button>
            <button className="btn primary" onClick={() => openReport('/api/report/ozet.pdf')}>Özet PDF + kaynakça</button>
          </span>
        }
      >
        <p className="quote">{p.question}</p>
      </Panel>

      <div className={`verdict ${p.verdict.level}`}>
        <small>{VERDICT_TITLE[p.verdict.level]} · şu anki kanıta göre, canlı</small>
        <p>{p.verdict.text}</p>
      </div>

      <div className="grid2">
        <Panel title="Problem"><Claims items={p.problem} /></Panel>
        <Panel title="Çözüm"><Claims items={p.solution} /></Panel>
      </div>

      <Panel title="Vaat ve kanıt" right={<span>her satırda nasıl bilindiği yazılıdır; ölçülemeyen tahminle doldurulmaz</span>}>
        <div className="claims">
          {p.promise.map((r) => {
            const [label, cls] = STATUS[r.status] ?? ['?', 'pend']
            return (
              <div key={r.id} className="claim">
                <div className="meta">
                  <span className="cid">{r.id}</span>
                  <span className={`pill ${cls}`}>{label}</span>
                  <span className={`pill ${TAG[r.tag] ?? 'pend'}`}>{r.tag}</span>
                </div>
                <b style={{ color: 'var(--c-text)', fontWeight: 600 }}>{r.promise}</b>
                <div style={{ marginTop: 2 }}>{r.evidence}</div>
              </div>
            )
          })}
        </div>
      </Panel>

      <Panel title={`CO₂ yöntemi · bölge: ${p.region_name}`} right={<span className="pill src">kaynaklı</span>}>
        <table>
          <thead><tr><th>Kaynak</th><th>İşletme g/kWh</th><th>Aralık</th><th>Yaşam döngüsü*</th><th>Kaynakça</th></tr></thead>
          <tbody>
            {p.emission.map((e) => (
              <tr key={e.source}>
                <td title={e.basis}>{e.source}</td>
                <td>{n(e.operating_g, 1)}</td>
                <td>{e.range ? `${n(e.range[0], 0)}–${n(e.range[1], 0)}` : '—'}</td>
                <td>{e.lifecycle_g != null ? n(e.lifecycle_g, 0) : '—'}</td>
                <td>{e.refs.map((r) => <a key={r} className="refchip" href={`#ref-${r}`} style={{ marginRight: 4 }}>{r}</a>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="note" style={{ marginTop: 8 }}>
          * Yaşam döngüsü medyanı bilgi içindir, toplamlara girmez. {p.emission_note}
        </div>
      </Panel>

      <ValidationPanel />

      <Panel title="Sınırlar ve dürüstlük notları"><Claims items={p.limits} /></Panel>

      <Panel title="Kaynakça" right={<span>her kaynağın yanında nasıl doğrulandığı yazılıdır</span>}>
        <div className="refs">
          {p.references.map((r) => (
            <div key={r.id} id={`ref-${r.id}`} className="ref">
              <b>[{r.id}] {r.cite}</b>
              <div><i>Kullanım:</i> {r.used}</div>
              <div className="chk"><i>Doğrulama (28 Kas 2026):</i> {r.checked}</div>
              <a href={r.url} target="_blank" rel="noopener noreferrer">{r.url}</a>
            </div>
          ))}
        </div>
      </Panel>
    </main>
  )
}
