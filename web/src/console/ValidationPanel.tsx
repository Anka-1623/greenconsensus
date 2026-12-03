// The simulated weather and PV/wind generation against real data (PVGIS, Ankara, 12 Nov - 12 Dec, 2015-2020).
import { useEffect, useState } from 'react'
import { n } from '../format'
import { LineChart } from '../ui/LineChart'
import type { Validation } from '../types'
import { apiFetch } from '../session'
import { Panel } from './views'

const STATUS: Record<string, [string, string]> = { ok: ['ok', 'uyuyor'], partial: ['wait', 'kısmen'], fail: ['wait', 'uyumsuz'], unvalidated: ['wait', 'doğrulanmadı'] }
const hour = (x: number) => `${String(Math.round(x)).padStart(2, '0')}:00`

export function ValidationPanel() {
  const [v, setV] = useState<Validation | null>(null)
  useEffect(() => {
    apiFetch('/api/analysis/validation').then((r) => r.json()).then(setV).catch(() => {})
  }, [])
  if (!v) return <Panel title="Gerçek veriyle doğrulama"><div className="note">yükleniyor…</div></Panel>
  const r = v.real
  const p = v.clear_profile
  const hrs = Array.from({ length: 24 }, (_, i) => i)
  return (
    <Panel title="Gerçek veriyle doğrulama · PVGIS, Ankara" right={<a className="btn" href={r.url} target="_blank" rel="noopener noreferrer">kaynak [K11]</a>}>
      <div className="note">
        Simüle hava ve üretim, PVGIS'in (AB Ortak Araştırma Merkezi) {r.years[0]}–{r.years[1]} yılları {r.window} aralığına ait {r.days} günlük gerçek verisiyle karşılaştırıldı: 1 kWp, 30° eğim, güney. <b>Model bu karşılaştırmaya göre ayarlanmadı</b>; sapmalar olduğu gibi gösterilir.
      </div>
      <h3 style={{ margin: '10px 0 4px' }}>Açık gün senaryosu ↔ gerçek en açık %10 gün (W/kWp, yerel saat)</h3>
      <LineChart
        xs={hrs}
        unit="W"
        height={130}
        yMin={0}
        xFmt={hour}
        series={[
          { name: 'simülasyon (açık gün)', color: 'var(--v-solar)', values: p.sim_w },
          { name: 'gerçek (PVGIS)', color: 'var(--blue)', values: p.real_w },
        ]}
      />
      <div className="note" style={{ marginTop: 4 }}>
        Günlük verim {n(p.yield_sim, 2)} ↔ {n(p.yield_real, 2)} kWh/kWp ({n((p.yield_sim / p.yield_real - 1) * 100, 0)}%), profil korelasyonu {n(p.corr, 3)}, tepe {n(p.peak_w_sim, 0)} ↔ {n(p.peak_w_real, 0)} W (ikisi de saat {p.peak_hour_real}), RMS fark tepenin %{n(p.nrmse_pct, 0)}'i.
      </div>
      <table style={{ marginTop: 10 }}>
        <thead><tr><th>Senaryo</th><th className="num">PV (kWh/kWp/gün)</th><th className="num">gerçek günlerin %'si altında</th><th className="num">Sıcaklık</th><th className="num">Rüzgâr</th><th className="num">Türbin kapasite faktörü</th></tr></thead>
        <tbody>
          {v.scenarios.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td>
              <td className="num">{n(s.yield_mean, 2)} ± {n(s.yield_sd, 2)}</td>
              <td className="num">%{n(s.real_percentile, 0)}</td>
              <td className="num">{n(s.t_mean_c, 1)} °C</td>
              <td className="num">{n(s.wind_mean_ms, 1)} m/s</td>
              <td className={`num ${s.wind_cf > 5 * r.wind_cf_115 ? 'rd' : ''}`}>%{n(s.wind_cf * 100, 0)}</td>
            </tr>
          ))}
          <tr className="mu">
            <td>Gerçek (PVGIS / ERA5, {r.days} gün)</td>
            <td className="num">{n(r.yield_mean, 2)} (%10–%90: {n(r.yield_p10, 2)}–{n(r.yield_p90, 2)})</td>
            <td className="num">—</td>
            <td className="num">{n(r.t_mean_c, 1)} °C</td>
            <td className="num">{n(r.ws10_mean_ms, 1)} m/s (10 m)</td>
            <td className="num">%{n(r.wind_cf_115 * 100, 1)} (1,4× çarpanla %{n(r.wind_cf_140 * 100, 1)})</td>
          </tr>
        </tbody>
      </table>
      <div style={{ marginTop: 10 }}>
        {v.findings.map((f) => (
          <div key={f.id} className="note" style={{ marginBottom: 6 }}>
            <span className={`pill ${STATUS[f.status][0]}`}>{f.id} · {STATUS[f.status][1]}</span> {f.text}
          </div>
        ))}
      </div>
      <div className="note" style={{ marginTop: 4 }}>{v.notes[1]} {v.notes[3]}</div>
    </Panel>
  )
}
