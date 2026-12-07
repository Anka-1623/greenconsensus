// What does community sharing change? The same simulated day with and without it (paired counterfactual).
import { useEffect, useState } from 'react'
import { n } from '../format'
import type { SharingImpact } from '../types'
import { apiFetch } from '../session'
import { Panel } from './views'
import { HomeMoneyPanel } from './HomeMoneyPanel'

const SCEN: [string, string][] = [['clear', 'Açık gün'], ['cloudy', 'Parçalı bulutlu'], ['windy', 'Kapalı ve rüzgârlı'], ['cold', 'Soğuk ve açık']]

export function SharingImpactPanel({ scenario }: { scenario: string }) {
  const [sc, setSc] = useState(scenario)
  const [r, setR] = useState<SharingImpact | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    setBusy(true)
    setErr('')
    // paint "hesaplanıyor" first: two simulated days run synchronously in WebAssembly (a fraction of a second)
    const id = window.setTimeout(
      () =>
        apiFetch(`/api/analysis/sharing?scenario=${sc}`)
          .then((x) => x.json())
          .then((d) => alive && setR(d))
          .catch((e) => alive && setErr(String(e.message)))
          .finally(() => alive && setBusy(false)),
      30,
    )
    return () => {
      alive = false
      window.clearTimeout(id)
    }
  }, [sc])
  const d = (a: number, b: number) => `${b < a ? '−' : '+'}%${n(Math.abs((b / Math.max(a, 1e-9) - 1) * 100), 0)}`
  const homes = r ? [...r.homes].sort((a, b) => b.import_without_kwh - b.import_with_kwh - (a.import_without_kwh - a.import_with_kwh)) : []
  return (
    <>
    <Panel
      title="Paylaşımın etkisi · aynı gün, paylaşımsız karşı-senaryo"
      right={
        <select className="btn" value={sc} onChange={(e) => setSc(e.target.value)} disabled={busy}>
          {SCEN.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      }
    >
      {err && <div className="note rd">{err}</div>}
      {!r ? (
        <div className="note">hesaplanıyor…</div>
      ) : (
        <>
          <table style={{ opacity: busy ? 0.5 : 1 }}>
            <thead><tr><th>Bir simüle gün ({r.scenario_name})</th><th className="num">Paylaşımsız</th><th className="num">Paylaşımlı</th><th className="num">Fark</th></tr></thead>
            <tbody>
              <tr><td>Şebekeden alınan</td><td className="num">{n(r.without.import_kwh, 0)} kWh</td><td className="num">{n(r.with.import_kwh, 0)} kWh</td><td className="num ok">{d(r.without.import_kwh, r.with.import_kwh)}</td></tr>
              <tr><td>Şebekeye verilen</td><td className="num">{n(r.without.export_kwh, 0)} kWh</td><td className="num">{n(r.with.export_kwh, 0)} kWh</td><td className="num ok">{d(r.without.export_kwh, r.with.export_kwh)}</td></tr>
              <tr><td>Kendine yeterlilik</td><td className="num">%{n(r.without.self_sufficiency_pct, 0)}</td><td className="num">%{n(r.with.self_sufficiency_pct, 0)}</td><td className="num ok">+{n(r.with.self_sufficiency_pct - r.without.self_sufficiency_pct, 0)} puan</td></tr>
              <tr><td>Zirve şebekeden çekiş (TR-1)</td><td className="num">{n(r.without.peak_import_kw, 0)} kW</td><td className="num">{n(r.with.peak_import_kw, 0)} kW</td><td className="num ok">{d(r.without.peak_import_kw, r.with.peak_import_kw)}</td></tr>
              <tr><td>Hat ve trafo kaybı</td><td className="num">{n(r.without.loss_kwh, 1)} kWh</td><td className="num">{n(r.with.loss_kwh, 1)} kWh</td><td className="num rd">{d(r.without.loss_kwh, r.with.loss_kwh)}</td></tr>
              <tr><td>CO₂: alınmayan ithalat sayılırsa <span className="pill model">platform görünümü</span></td><td className="num" colSpan={2}>{n(r.co2_imports_avoided_kg, 0)} kg önlenmiş görünür</td><td className="num am">tavan</td></tr>
              <tr><td>CO₂: net, bataryada kalan düzeltilmiş <span className="pill calc">hesaplandı</span></td><td className="num" colSpan={2}>{n(r.co2_net_kg, 1)} kg</td><td className={`num ${r.co2_net_kg > 0.5 ? 'ok' : 'rd'}`}>{r.co2_net_kg > 0.5 ? 'küçük kazanç' : 'kazanç yok'}</td></tr>
            </tbody>
          </table>
          <div className="note" style={{ marginTop: 6 }}>
            <b>Sonuç:</b> paylaşım şebeke ile alışverişi ve zirve çekişi belirgin biçimde azaltır, kendine yeterliliği artırır. Ama <b>enerji tasarrufu getirmez</b>: üretim ve yük iki kolda aynıdır, net fark yalnızca kayıplardır ve paylaşım kayıpları <b>artırır</b>. Bu yüzden "önlenen CO₂" iddiası sayma biçimine bağlıdır: ithalat sayılırsa {n(r.co2_imports_avoided_kg, 0)} kg görünür, net ise {n(r.co2_net_kg, 1)} kg. Parasal karşılığı aşağıdaki Ev kazancı bölümünde, Türkiye mesken kurallarıyla ayrıca hesaplandı.
          </div>
          <table style={{ marginTop: 8, opacity: busy ? 0.5 : 1 }}>
            <thead><tr><th>Ev (en çok yararlanan önce)</th><th>Çatı GES</th><th className="num">Alınan: paylaşımsız → paylaşımlı</th><th className="num">Verilen: paylaşımsız → paylaşımlı</th></tr></thead>
            <tbody>
              {homes.slice(0, 6).map((h) => (
                <tr key={h.id}>
                  <td>{h.id}</td><td>{h.has_pv ? 'var' : 'yok'}</td>
                  <td className="num">{n(h.import_without_kwh, 1)} → {n(h.import_with_kwh, 1)} kWh</td>
                  <td className="num">{n(h.export_without_kwh, 1)} → {n(h.export_with_kwh, 1)} kWh</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="note" style={{ marginTop: 4 }}>{r.notes[0]}</div>
        </>
      )}
    </Panel>
    {r && <HomeMoneyPanel r={r} scenario={sc} busy={busy} />}
    </>
  )
}
