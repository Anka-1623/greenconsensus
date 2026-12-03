// Security tables for the adaptive committee: what happens when the real attacker is stronger than assumed, when stake is
// unequal, and when attackers misbehave in ways other than staying silent. Everything but the Monte Carlo tables is exact.
import { useEffect, useState } from 'react'
import { n, sci } from '../format'
import type { SecurityReport } from '../types'
import { apiFetch } from '../session'
import { Panel } from './views'

export function SecurityPanel() {
  const [r, setR] = useState<SecurityReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = (mc: boolean) => {
    setErr('')
    setBusy(true)
    // let the browser paint "hesaplanıyor" before the (synchronous, WebAssembly) Monte Carlo blocks the page for a moment
    window.setTimeout(
      () =>
        apiFetch(`/api/security?mc=${mc ? 1 : 0}`)
          .then(async (x) => {
            const d = await x.json()
            if (!x.ok) throw new Error(d.error ?? 'hesaplanamadı')
            setR(d)
          })
          .catch((e) => setErr(String(e.message)))
          .finally(() => setBusy(false)),
      30,
    )
  }
  useEffect(() => load(false), [])
  if (!r) return <Panel title="Güvenlik taraması">{err ? <div className="note rd">{err}</div> : <div className="note">hesaplanıyor…</div>}</Panel>
  const hasMc = r.mc_check.length > 0
  const attacks = r.behaviours.filter((b) => b.behaviour !== 'Saldırgan yok (temiz)')
  return (
    <Panel
      title="Güvenlik taraması · tek bir (N, f) noktasının ötesi"
      right={
        <button className="btn" onClick={() => load(true)} disabled={busy}>
          {busy ? 'hesaplanıyor…' : hasMc ? 'Monte Carlo\'yu yenile' : 'Monte Carlo tablolarını hesapla'}
        </button>
      }
    >
      {err && <div className="note rd">{err}</div>}
      <h3 style={{ margin: '4px 0' }}>1. Komite bir saldırgan payına göre boyutlanır; gerçek saldırgan daha güçlüyse? <span className="pill calc">hesaplandı</span></h3>
      <table>
        <thead>
          <tr><th>Tasarım varsayımı</th><th>k</th>{r.matrix[0].cells.map((c) => <th key={c.actual_pct}>gerçek %{n(c.actual_pct, 0)}</th>)}</tr>
        </thead>
        <tbody>
          {r.matrix.map((row) => (
            <tr key={row.design_pct}>
              <td>saldırgan ≤ %{n(row.design_pct, 0)}{Math.abs(row.design_pct - r.design_pct) < 0.5 ? ' (şu an)' : ''}</td>
              <td>{row.k}</td>
              {row.cells.map((c) => (
                <td key={c.actual_pct} className={c.risk <= r.target_risk ? 'ok' : c.risk < 0.01 ? 'am' : 'rd'}>{c.risk === 0 ? '0' : sci(c.risk)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="note" style={{ marginTop: 4 }}>
        Hücre: komitede en az ⌈k/3⌉ saldırgan çıkma olasılığı (yeşil: hedef ≤ {sci(r.target_risk)} tutuyor). PBFT, saldırgan %33'ten azsa her hücrede güvenlidir. Güvenli olmak için varsayılan pay yükseldikçe k büyür ve tasarruf azalır: %30 varsayımı k = {r.matrix[3].k} ister.
      </div>

      <h3 style={{ margin: '12px 0 4px' }}>2. Havuz büyüdükçe tasarruf <span className="pill calc">hesaplandı</span></h3>
      <table>
        <thead><tr><th>N</th><th>k (saldırgan %{n(r.design_pct, 0)})</th><th>PBFT mesaj/blok</th><th>Green mesaj/blok</th><th>azalma</th></tr></thead>
        <tbody>
          {r.scale.map((s) => (
            <tr key={s.n}><td>{s.n}</td><td>{s.k}</td><td>{n(s.msgs_pbft, 0)}</td><td>{n(s.msgs_green, 0)}</td><td className="ok">−%{n(s.reduction_pct, 0)}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="note" style={{ marginTop: 4 }}>Komite havuzdan yavaş büyür; tasarruf büyük ağlarda daha belirgindir (model, mesaj sayısı).</div>

      <h3 style={{ margin: '12px 0 4px' }}>3. Saldırgan davranışı ve lider kuralı <span className="pill calc">hesaplandı</span></h3>
      <table>
        <thead>
          <tr><th>Davranış</th><th>Havuz</th><th>blok onayı</th><th>doğrulama/blok</th><th>boşa doğrulama</th><th>görünüm değ. (rastgele sıra)</th><th>görünüm değ. (sahte beyan)</th></tr>
        </thead>
        <tbody>
          {attacks.map((b) => (
            <tr key={b.behaviour + b.mode}>
              <td>{b.behaviour}</td>
              <td>{b.mode.startsWith('PBFT') ? `PBFT (${b.voters})` : `Green (${b.voters})`}</td>
              <td>%{n(b.finalized_pct, 1)}</td>
              <td>{n(b.e_verifications, 0)}</td>
              <td>{b.wasted_verifications > 0 ? `${n(b.wasted_verifications, 0)} (+%${n(b.wasted_pct, 0)})` : '0'}</td>
              <td>{n(b.e_view_changes_random, 2)} · +{n(b.extra_latency_random_ms, 0)} ms</td>
              <td className={b.e_view_changes_spoofed != null ? 'rd' : 'mu'}>{b.e_view_changes_spoofed != null ? `${n(b.e_view_changes_spoofed, 1)} · +${n((b.extra_latency_spoofed_ms ?? 0) / 1000, 1)} sn` : "yok (PBFT'te beyan yok)"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="note" style={{ marginTop: 4 }}>
        Çifte oy ve geçersiz imza, dürüst düğümlere boşa doğrulama yaptırır: saldırı maliyeti büyük havuzda (PBFT) mutlak olarak daha yüksektir. Önceki modelde yalnız sessiz düğüm vardı. <b>Lider kuralı:</b> enerji farkındalıklı kural lideri herkese açık güneş fazlası sayılarından seçer; saldırgan beyanını en büyük yaparsa her blokta ilk o seçilir ve komitedeki her saldırgan bir görünüm değişikliği (zaman aşımı {n(r.timeout_ms, 0)} ms) harcatır. Hash-rastgele sırada beklenen değer yalnızca b/(h+1). Çözüm: beyan yerine sayaç imzalı ölçüm ya da en iyi birkaç adaydan hash-rastgele seçim.
      </div>

      {hasMc && (
        <>
          <h3 style={{ margin: '12px 0 4px' }}>4. Formül doğru mu? Monte Carlo ile karşılaştırma <span className="pill meas">simüle edildi</span></h3>
          <table>
            <thead><tr><th>N / saldırgan / k</th><th>hipergeometrik</th><th>Monte Carlo ({n(r.mc_check[0].trials, 0)} komite)</th><th>z</th></tr></thead>
            <tbody>
              {r.mc_check.map((c) => (
                <tr key={`${c.n}-${c.m}-${c.k}`}>
                  <td>{c.n} / {c.m} / {c.k}</td><td>{sci(c.exact)}</td><td>{sci(c.mc)}</td><td className={Math.abs(c.z) < 3 ? 'ok' : 'rd'}>{n(c.z, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="note" style={{ marginTop: 4 }}>|z| &lt; 3: formül ile örnekleme uyuşuyor (formülün bir karşı kontrolü).</div>

          <h3 style={{ margin: '12px 0 4px' }}>5. Stake eşit değilse <span className="pill meas">simüle edildi</span></h3>
          <table>
            <thead><tr><th>Stake dağılımı</th><th>saldırgan</th><th>ilk 5 doğrulayıcı</th><th>risk (k = {r.stake[0].k_equal})</th><th>gereken k (hedef ≤ {sci(r.stake[0].target_mc)})</th></tr></thead>
            <tbody>
              {r.stake.map((s) => (
                <tr key={s.label}>
                  <td>{s.label}</td>
                  <td>{s.attackers} düğüm · stake %{n(s.attacker_stake_pct, 0)}</td>
                  <td>stake %{n(s.top5_stake_pct, 0)}</td>
                  <td className={s.risk_at_k_equal_upper95 <= s.target_mc ? 'ok' : 'rd'}>{s.risk_at_k_equal === 0 ? `0 (≤ ${sci(s.risk_at_k_equal_upper95)})` : sci(s.risk_at_k_equal)}</td>
                  <td>{s.k_needed ?? '> N'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="note" style={{ marginTop: 4 }}>
            Ağırlıklı örnekleme (iadesiz); hata = saldırgan stake'i komite stake'inin 1/3'ünü bulur. {r.stake[0].trials} deneme/hücre, 0 olayda üst sınır 3/deneme. Eşit stake'te ve stake yaygınken k = {r.k} yeter; birkaç büyük doğrulayıcıyı ele geçiren saldırgan komiteyi k = {r.k}'de büyük olasılıkla ele geçirir. Bu yüzden <b>eşit stake varsayımı güvenlik için kritik</b>: gerçek bir dağıtımda stake yoğunluğu ölçülmeli ya da stake sınırı (üst limit) konmalıdır.
          </div>
        </>
      )}
      <div className="note" style={{ marginTop: 8 }}>{r.notes.slice(-1)[0]}</div>
    </Panel>
  )
}
