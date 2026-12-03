// The PBFT reference sends n² messages, so any smaller quorum looks good against it. These are the fairer comparisons:
// Green with the certificate checks of the nodes outside the committee, and a linear (leader-centric, HotStuff-style) BFT.
import { n } from '../format'
import type { ExpStatus } from '../types'

type Result = NonNullable<ExpStatus['result']>

export function BaselinesPanel({ r }: { r: Result }) {
  const b = r.baselines
  const l = b.linear
  const red = (a: number, x: number) => `${x <= a ? '−' : '+'}%${n(Math.abs((1 - x / a) * 100), 0)}`
  return (
    <div style={{ marginTop: 14 }}>
      <h3 style={{ margin: '4px 0' }}>Daha adil referanslar <span className="pill meas">ölçüldü</span></h3>
      <table>
        <thead>
          <tr>
            <th>Metrik (blok başına)</th>
            <th>PBFT (n={r.n})</th>
            <th>Green (k={r.k}), komite içi</th>
            <th>Green + sertifika doğrulaması</th>
            <th>Doğrusal BFT (HotStuff tarzı)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Mesaj</td>
            <td>{n(r.pbft.messages_per_block, 0)}</td>
            <td>{n(r.green.messages_per_block, 0)}</td>
            <td>{n(r.green.messages_per_block, 0)}</td>
            <td className="ok">{n(l.messages_per_block, 0)} <small>({red(r.green.messages_per_block, l.messages_per_block)} Green'e göre)</small></td>
          </tr>
          <tr>
            <td>İmza doğrulama</td>
            <td>{n(r.pbft.verifications_per_block, 0)}</td>
            <td>{n(r.green.verifications_per_block, 0)}</td>
            <td>{n(b.green_with_cert_verifications_per_block, 0)}</td>
            <td className="rd">{n(l.verifications_per_block, 0)}</td>
          </tr>
          <tr>
            <td>CPU süresi</td>
            <td>{n(r.pbft.cpu_ms_per_block, 1)} ms</td>
            <td>{n(r.green.cpu_ms_per_block, 1)} ms ({red(r.pbft.cpu_ms_per_block, r.green.cpu_ms_per_block)})</td>
            <td>{n(b.green_with_cert_cpu_ms_per_block, 1)} ms ({red(r.pbft.cpu_ms_per_block, b.green_with_cert_cpu_ms_per_block)})</td>
            <td className="rd">{n(l.cpu_ms_per_block, 1)} ms ({red(r.pbft.cpu_ms_per_block, l.cpu_ms_per_block)})</td>
          </tr>
          <tr>
            <td>CPU azalması (PBFT'ye göre, eşleşmiş)</td>
            <td>—</td>
            <td>{r.cpu_reduction_pct ? `−%${n(r.cpu_reduction_pct.mean, 1)} ± ${n(r.cpu_reduction_pct.ci95, 1)}` : '—'}</td>
            <td>{b.green_with_cert_reduction_pct ? `−%${n(b.green_with_cert_reduction_pct.mean, 1)} ± ${n(b.green_with_cert_reduction_pct.ci95, 1)}` : '—'}</td>
            <td>{b.linear_cpu_vs_pbft_pct ? `${b.linear_cpu_vs_pbft_pct.mean < 0 ? '+' : '−'}%${n(Math.abs(b.linear_cpu_vs_pbft_pct.mean), 1)} ± ${n(b.linear_cpu_vs_pbft_pct.ci95, 1)}` : '—'}</td>
          </tr>
          <tr>
            <td>Finalite gecikmesi (ort.)</td>
            <td>{n(r.pbft.latency_ms_mean, 0)} ms</td>
            <td>{n(r.green.latency_ms_mean, 0)} ms</td>
            <td>{n(r.green.latency_ms_mean, 0)} ms</td>
            <td>{n(l.latency_ms_mean, 0)} ms</td>
          </tr>
        </tbody>
      </table>
      <div className="note" style={{ marginTop: 6 }}>
        <b>Sertifika doğrulaması:</b> komite dışındaki düğümler bloğu kabul etmeden önce onay sertifikasını (q Ed25519 imzası) doğrular; bu iş ana tabloda yoktu ({n(b.cert_verifications_per_block, 0)} doğrulama, {n(b.cert_cpu_ms_per_block, 1)} ms/blok) ve CPU azalmasını küçültür.
        <b> Doğrusal BFT:</b> oylar lider üzerinden toplanır, mesaj sayısı n ile büyür ({n(l.messages_per_block, 0)}); ama Ed25519 imzaları toplanamadığından her replika sertifikadaki q imzayı doğrular ve CPU işi PBFT'den bile fazladır. Gecikme 3 oy aşaması yüzünden daha yüksektir ({l.blocks} blok, her eşleşmiş kümede bir tane).
      </div>
      <table style={{ marginTop: 8 }}>
        <thead><tr><th>Toplu imza modeli (varsayım)</th><th>doğrulama (Ed25519 eşdeğeri)</th><th>Green'e göre</th><th>PBFT'ye göre</th><th>lider payı</th></tr></thead>
        <tbody>
          {b.aggregate.map((a) => (
            <tr key={a.units}>
              <td>toplu doğrulama = {n(a.units, 0)} × Ed25519</td>
              <td>{n(a.verification_units, 0)}</td>
              <td className={a.vs_green_pct < 0 ? 'ok' : 'rd'}>{a.vs_green_pct < 0 ? '−' : '+'}%{n(Math.abs(a.vs_green_pct), 0)}</td>
              <td className="ok">−%{n(Math.abs(a.vs_pbft_pct), 0)}</td>
              <td>%{n(a.leader_share_pct, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="note" style={{ marginTop: 6 }}>
        <span className="pill model">model</span> BLS gibi toplu imzayla her replika bir toplu doğrulama yapar. Pairing maliyeti bu çalışmada ölçülmedi; Ed25519'un 10–30 katı bir <b>varsayımdır</b>. Sonuç bu faktöre bağlıdır: 10 katında doğrusal protokol Green'den ucuzdur, 30 katında pahalıdır. Her durumda <b>mesaj sayısında doğrusal protokol Green'den ≈ {n(r.green.messages_per_block / l.messages_per_block, 0)} kat azdır</b>: komite fikrinin avantajı klasik PBFT referansına göredir. Lider payı, bir lider-seçme kuralının (ör. enerji farkındalıklı) kaydırabileceği işin tavanıdır: doğrusal protokolde ölçülen ≈ %{n(l.leader_share_pct, 1)} (Ed25519 sertifika), toplu imza modelinde 1/h.
      </div>
    </div>
  )
}
