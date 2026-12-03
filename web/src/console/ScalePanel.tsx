// "So what?": how big is the consensus's own energy next to the energy it records, and when would the committee's saving matter?
import { useEffect, useState } from 'react'
import { n } from '../format'
import type { ScaleAnalysis } from '../types'
import { apiFetch } from '../session'

const wh = (v: number) => (v >= 1000 ? `${n(v / 1000, 1)} kWh` : v >= 1 ? `${n(v, 1)} Wh` : `${n(v, 3)} Wh`)
const range = (a: [number, number]) => `${wh(a[0])} – ${wh(a[1])}`

/** `ready` flips when an experiment result exists, so the analysis appears right after a run. */
export function ScalePanel({ ready }: { ready: boolean }) {
  const [a, setA] = useState<ScaleAnalysis | null>(null)
  useEffect(() => {
    if (!ready) return setA(null)
    apiFetch('/api/analysis/scale').then((r) => (r.ok ? r.json() : null)).then(setA).catch(() => setA(null))
  }, [ready])
  if (!a) return null
  const d = a.rows[0]
  const big = a.rows[a.rows.length - 1]
  return (
    <div style={{ marginTop: 14 }}>
      <h3 style={{ margin: '4px 0' }}>Ölçek: konsensüsün enerjisi yönettiği enerjinin neresinde? <span className="pill model">model · güç varsayım</span></h3>
      <table>
        <thead>
          <tr><th>Durum</th><th className="num">k</th><th className="num">Yönetilen enerji / gün</th><th className="num">PBFT konsensüs / gün</th><th className="num">Green konsensüs / gün</th><th className="num">Tasarruf ÷ cihazların boşta çekişi</th><th className="num">Çekirdek meşguliyeti PBFT / Green</th></tr>
        </thead>
        <tbody>
          {a.rows.map((r, i) => (
            <tr key={r.label}>
              <td>{r.label}{i > 0 && <span className="mu"> (formül)</span>}</td>
              <td className="num">{r.k}</td>
              <td className="num">{n(r.managed_kwh_day, 0)} kWh</td>
              <td className="num">{range(r.pbft_wh_day)}</td>
              <td className="num">{range(r.green_wh_day)}</td>
              <td className={`num ${r.saving_vs_idle_pct[1] > 10 ? 'ok' : 'mu'}`}>%{n(r.saving_vs_idle_pct[0], r.saving_vs_idle_pct[0] < 0.1 ? 4 : 1)} – %{n(r.saving_vs_idle_pct[1], r.saving_vs_idle_pct[1] < 0.1 ? 4 : 1)}</td>
              <td className="num">%{n(r.pbft_busy_pct, 2)} / %{n(r.green_busy_pct, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="note" style={{ marginTop: 6 }}>
        <b>Sonuç:</b> demo boyutunda ({d.n} doğrulayıcı, 15 dk blok) konsensüsün aktif CPU enerjisi yönettiği enerjinin <b>milyonda {n(d.pbft_ppm_of_managed[0], 2)}–{n(d.pbft_ppm_of_managed[1], 2)}'ı</b> kadardır ve cihazların boşta çekişinin yanında yok sayılır. Komitenin tasarrufu ancak çok büyük havuz ve yüksek blok hızında görünür olur: {big.n.toLocaleString('tr-TR')} doğrulayıcı ve saniyede bir blokta PBFT her doğrulayıcının bir çekirdeğinin %{n(big.pbft_busy_pct, 0)}'ini ister, komite %{n(big.green_busy_pct, 2)}'ini; orada tasarruf cihazların boşta çekişini aşar. Yani <b>konsensüs tasarrufu bu ürünün değer önerisi değildir</b>; değer enerji yönetiminin kendisi ve denetlenebilir kayıttır, konsensüs araştırma bileşenidir.
      </div>
      <div className="note" style={{ marginTop: 4 }}>
        Enerji = CPU saniyesi × <b>varsayılan</b> çekirdek gücü ({a.active_w[0]} W düşük güçlü ağ geçidi – {a.active_w[1]} W dizüstü sınıfı); RAPL olmadığı için güç ölçülmedi, yalnızca CPU süresi ölçüldü (bir doğrulama ≈ {n(a.unit_us, 0)} µs bu cihazda). Cihazların boşta çekişi {a.idle_w} W/cihaz varsayımı. Büyük ölçek satırları ölçülmedi, kapalı formülden (n² büyümesi) ölçeklendi; ağ, bellek, radyo ve görünüm değişikliği dahil değil (Green satırları komite dışı düğümlerin sertifika doğrulamasını içerir).
      </div>
    </div>
  )
}
