// The simulated weather and PV/wind generation against real data (PVGIS, Ankara, 12 Nov - 12 Dec, 2015-2020), and the
// simulated home loads against measured homes (Open Power System Data, Konstanz) and the Turkish consumption distribution.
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
  const l = v.loads
  const hrs = Array.from({ length: 24 }, (_, i) => i)
  return (
    <Panel title="Gerçek veriyle doğrulama · PVGIS ve ölçülmüş evler" right={<span style={{ display: 'flex', gap: 6 }}><a className="btn" href={r.url} target="_blank" rel="noopener noreferrer">PVGIS [K11]</a><a className="btn" href={l.url} target="_blank" rel="noopener noreferrer">ev verisi [K12]</a></span>}>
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
      <h3 style={{ margin: '14px 0 4px' }}>Ev yükü biçimi: taban + cihaz, ısıtma ve araç hariç (1 = ortalama bir saat, yerel saat)</h3>
      <LineChart
        xs={hrs}
        unit="×"
        height={130}
        yMin={0}
        xFmt={hour}
        yFmt={(y) => n(y, 1)}
        series={[
          { name: `simülasyon (20 ev, ${l.sim_days} senaryo günü)`, color: 'var(--v-load)', values: l.sim_shape },
          { name: `ölçülen (${l.place})`, color: 'var(--blue)', values: l.real_shape },
        ]}
      />
      <div className="note" style={{ marginTop: 4 }}>
        Biçim korelasyonu {n(l.corr, 2)}; tepe saati {l.peak_hour_sim} ↔ {l.peak_hour_real}; akşam (17–23) / gündüz (09–17) oranı {n(l.evening_to_day_sim, 2)} ↔ {n(l.evening_to_day_real, 2)}. Ölçülen evler Alman haneleridir; Türkiye için saatlik hane profili bulunamadı.
      </div>
      <table style={{ marginTop: 10 }}>
        <thead><tr><th>Ev yükü (kWh/gün)</th><th className="num">Simülasyon</th><th className="num">Ölçülen evler</th></tr></thead>
        <tbody>
          <tr><td>Taban + cihaz</td><td className="num">{n(l.sim_base_mean, 1)} ({n(l.sim_base_min, 1)}–{n(l.sim_base_max, 1)})</td><td className="num">{n(l.real_base_mean, 1)} ({n(l.real_base_min, 1)}–{n(l.real_base_max, 1)})</td></tr>
          <tr><td>Isı pompası ({l.sim_hp_homes} ev; soğuk senaryo / 4 senaryo ort.)</td><td className="num">{n(l.sim_hp_kwh_day_cold, 1)} / {n(l.sim_hp_kwh_day_mean, 1)}</td><td className="num">{l.real_hp_kwh_day.map((x) => n(x, 1)).join(' ve ')}</td></tr>
          <tr><td>Elektrikli araç şarjı ({l.sim_ev_homes} ev)</td><td className="num">{n(l.sim_ev_kwh_day, 1)}</td><td className="num">{n(l.real_ev_kwh_day, 1)} (tek ev)</td></tr>
          <tr className="mu"><td>Yıllığa çevrilince 4 000 kWh'yi aşan ev payı</td><td className={`num ${l.sim_over_4000_pct > 3 * l.tr_over_4000_pct ? 'rd' : ''}`}>%{n(l.sim_over_4000_pct, 0)}</td><td className="num">Türkiye ≈%{n(l.tr_over_4000_pct, 0)} [K13]</td></tr>
        </tbody>
      </table>
      <div style={{ marginTop: 10 }}>
        {v.findings.map((f) => (
          <div key={f.id} className="note" style={{ marginBottom: 6 }}>
            <span className={`pill ${STATUS[f.status][0]}`}>{f.id} · {STATUS[f.status][1]}</span> {f.text}
          </div>
        ))}
      </div>
      <div className="note" style={{ marginTop: 4 }}>{v.notes[1]} {v.notes[3]} {v.notes[4]}</div>
    </Panel>
  )
}
