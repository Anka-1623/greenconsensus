// Console sections opened from the side menu.
import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, cityCtl, post, scenarios, useHistory } from '../api'
import { clock, kw, kwh, n, pct, sci, short } from '../format'
import { LineChart } from '../ui/LineChart'
import type { Building, ExpStatus, LeaderAblation, Pick, Sample, Snapshot, Tx } from '../types'
import { LOCAL } from '../engine/local'
import { apiFetch, openReport } from '../session'
import { SecurityPanel } from './SecurityPanel'
import { BaselinesPanel } from './BaselinesPanel'
import { SharingImpactPanel } from './SharingImpactPanel'
import { FujiContext } from '../fuji/useAutoAnchor'
import { FujiPanel } from './FujiPanel'
import { ScalePanel } from './ScalePanel'

const COL = { solar: 'var(--v-solar)', wind: 'var(--v-wind)', green: 'var(--v-green)', grid: 'var(--v-grid)', load: 'var(--v-load)' }
const hx = (s: Sample[]) => s.map((x) => x.t_abs / 3600)
const hfmt = (h: number) => clock(((h % 24) + 24) % 24)

export function Panel({ title, right, children, style }: { title: string; right?: ReactNode; children: ReactNode; style?: React.CSSProperties }) {
  return (
    <div className="panel" style={style}>
      <div className="h"><span>{title}</span>{right}</div>
      {children}
    </div>
  )
}

/* ---------------- Evler ---------------- */
type HomeFilter = 'all' | 'pos' | 'neg' | 'ev' | 'nopv'
const KIND: Record<string, string> = { apartment: 'Apartman', tower: 'Ofis kulesi', mall: 'AVM', school: 'Okul', mosque: 'Cami', factory: 'Fabrika' }
export function HomesView({ snap, homeId, onSelect, top, buildings, onPick, pick }: { snap: Snapshot; homeId: string; onSelect: (id: string) => void; top: ReactNode; buildings: Building[]; onPick: (p: Pick) => void; pick: Pick }) {
  const [tab, setTab] = useState<'camlik' | 'city'>('camlik')
  if (tab === 'city') return <CityBuildings snap={snap} top={top} buildings={buildings} onPick={onPick} pick={pick} setTab={setTab} />
  return <CamlikHomes snap={snap} homeId={homeId} onSelect={onSelect} top={top} setTab={setTab} />
}

function CityBuildings({ snap, top, buildings, onPick, pick, setTab }: { snap: Snapshot; top: ReactNode; buildings: Building[]; onPick: (p: Pick) => void; pick: Pick; setTab: (t: 'camlik' | 'city') => void }) {
  const c = snap.city
  const [d, setD] = useState('all')
  const dn = Object.fromEntries(c.districts.map((x) => [x.id, x.name]))
  const rows = buildings.map((b, i) => ({ b, s: c.buildings[i] ?? [0, 0, 1, 0] })).filter((r) => d === 'all' || r.b.district === d)
  return (
    <main className="main">
      {top}
      <div className="top" style={{ marginTop: -4 }}>
        <div className="ctrl" style={{ marginLeft: 0 }}>
          <button className="btn" onClick={() => setTab('camlik')}>Çamlık evleri 20</button>
          <button className="btn on">Şehir binaları {buildings.length}</button>
        </div>
        <div className="ctrl">
          <button className={`btn ${d === 'all' ? 'on' : ''}`} onClick={() => setD('all')}>Tümü</button>
          {c.districts.map((x) => <button key={x.id} className={`btn ${d === x.id ? 'on' : ''}`} onClick={() => setD(x.id)}>{x.name.split(' ·')[0]}</button>)}
        </div>
      </div>
      <div className="panel tablewrap" style={{ padding: '4px 6px' }}>
        <table>
          <thead><tr><th>Bina</th><th>Tür</th><th>Bölge</th><th className="num">Kat</th><th className="num">Daire</th><th className="num">Çatı GES</th><th className="num">Tüketim</th><th className="num">Üretim</th><th>Durum</th></tr></thead>
          <tbody>
            {rows.map(({ b, s }) => (
              <tr key={b.id} className={`click ${pick.type === 'building' && pick.id === b.id ? 'selrow' : ''}`} onClick={() => onPick({ type: 'building', id: b.id })}>
                <td>{b.id} · {b.kind === 'apartment' ? (b.sub === 'toki' ? 'Toplu konut' : 'Apartman') : b.name}</td>
                <td>{KIND[b.kind]}</td>
                <td>{dn[b.district] ?? b.district}</td>
                <td className="num">{b.floors}</td>
                <td className="num">{b.flats || '—'}</td>
                <td className="num">{b.pv_kwp ? `${n(b.pv_kwp, 0)} kWp` : '—'}</td>
                <td className="num">{s[0] >= 1000 ? `${n(s[0] / 1000, 2)} MW` : `${n(s[0], 0)} kW`}</td>
                <td className="num">{s[1] > 0.5 ? `${n(s[1], 0)} kW` : '—'}</td>
                <td className={!s[2] || s[3] > 0.001 ? 'rd' : 'ok'}>{!s[2] ? 'durduruldu' : s[3] > 0.001 ? `kesinti %${n(s[3] * 100, 0)}` : 'besleniyor'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="note">Satıra tıkla: haritada seçilir, sağ panelde kontrolleri açılır (fabrikayı durdur, talep yönetimi, akıllı şarj, enerji kesme testi).</div>
    </main>
  )
}

function CamlikHomes({ snap, homeId, onSelect, top, setTab }: { snap: Snapshot; homeId: string; onSelect: (id: string) => void; top: ReactNode; setTab: (t: 'camlik' | 'city') => void }) {
  const [f, setF] = useState<HomeFilter>('all')
  const rows = snap.homes.filter((h) => {
    if (f === 'pos') return h.st.residual_kw > 0.05
    if (f === 'neg') return h.st.residual_kw < -0.05
    if (f === 'ev') return !!h.spec.ev
    if (f === 'nopv') return h.spec.pv_kwp === 0
    return true
  })
  const F: [HomeFilter, string][] = [['all', 'Tümü 20'], ['pos', 'Fazla veren'], ['neg', 'Açık veren'], ['ev', 'Araçlı'], ['nopv', 'Çatı GES yok']]
  return (
    <main className="main">
      {top}
      <div className="top" style={{ marginTop: -4 }}>
        <div className="ctrl" style={{ marginLeft: 0 }}>
          <button className="btn on">Çamlık evleri 20</button>
          <button className="btn" onClick={() => setTab('city')}>Şehir binaları</button>
        </div>
        <div className="ctrl">{F.map(([k, l]) => <button key={k} className={`btn ${f === k ? 'on' : ''}`} onClick={() => setF(k)}>{l}</button>)}</div>
      </div>
      <div className="note" style={{ marginTop: -6 }}>Ekipman profilleri 2026 piyasa aralıklarından seed 7 ile rastgele üretildi. Satıra tıkla: telefonda ve haritada seç.</div>
      <div className="panel tablewrap" style={{ padding: '4px 6px' }}>
        <table>
          <thead>
            <tr><th>Ev</th><th>Hane</th><th>Çatı GES</th><th>Batarya</th><th>Elektrikli araç</th><th>Isıtma</th><th className="num">Üretim</th><th className="num">Tüketim</th><th className="num">Net</th><th className="num">Bugün paylaşım</th></tr>
          </thead>
          <tbody>
            {rows.map((h) => {
              const s = h.st
              const sp = h.spec
              return (
                <tr key={sp.id} className={`click ${sp.id === homeId ? 'selrow' : ''}`} onClick={() => onSelect(sp.id)}>
                  <td>{sp.id}</td>
                  <td>{sp.occupants} kişi · {sp.feeder}</td>
                  <td>{sp.pv_kwp > 0 ? `${n(sp.pv_kwp, 1)} kWp · ${sp.panels}×` : '—'}</td>
                  <td>{sp.battery_kwh > 0 ? `${n(sp.battery_kwh, 0)} kWh · %${n((s.soc_kwh / sp.battery_kwh) * 100, 0)}` : '—'}</td>
                  <td>{sp.ev ? `${sp.ev.model.replace(' Standart Menzil', '').replace(' Uzun Menzil', ' Uzun')} · ${s.ev_home ? `%${n((s.ev_soc_kwh / sp.ev.capacity_kwh) * 100, 0)}` : 'yolda'}${s.ev_kw > 0.05 ? ' ⚡' : ''}` : '—'}</td>
                  <td>{sp.heating_label}</td>
                  <td className="num">{n(s.pv_kw, 2)}</td>
                  <td className="num">{n(s.load_kw, 2)}</td>
                  <td className="num" style={{ color: s.residual_kw > 0.05 ? 'var(--green)' : s.residual_kw < -0.05 ? 'var(--amber)' : undefined }}>{s.residual_kw > 0.05 ? '+' : ''}{n(s.residual_kw, 2)}</td>
                  <td className="num">{s.today.shared_out_kwh >= s.today.shared_in_kwh ? `↑ ${n(s.today.shared_out_kwh, 2)}` : `↓ ${n(s.today.shared_in_kwh, 2)}`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="note">kW değerleri anlık. Net: evin kendi bataryası ve aracından sonra dışarıya verdiği (+) ya da dışarıdan aldığı (−) güç. ⚡ araç şarj oluyor.</div>
    </main>
  )
}

/* ---------------- Üretim tesisleri ---------------- */
export function PlantsView({ snap, onPick, top }: { snap: Snapshot; onPick: (p: Pick) => void; top: ReactNode }) {
  const H = useHistory()
  const T = snap.totals
  const D = T.day
  const xs = hx(H)
  const c = snap.city
  const MW = (kw: number) => n(kw / 1000, 2)
  return (
    <main className="main scroll">
      {top}
      <div className="note">Şehir tesisleri</div>
      <div className="grid3">
        <button className="scencard" onClick={() => onPick({ type: 'asset', id: 'GES-2' })}><span>GES-2 · {n(c.ges2_kwp / 1000, 0)} MWp şehir güneş tarlası</span><b className="am" style={{ fontFamily: 'IBM Plex Mono', fontSize: 20 }}>{MW(c.ges2_kw)} MW</b><span>bugün {n(c.day.ges2_kwh / 1000, 1)} MWh · şehir dışı, batı</span></button>
        <button className="scencard" onClick={() => onPick({ type: 'asset', id: 'RES-2' })}><span>RES-2 · {c.res2_units} × {n(c.res2_unit_kw / 1000, 1)} MW rüzgâr çiftliği</span><b className="vi" style={{ fontFamily: 'IBM Plex Mono', fontSize: 20 }}>{MW(c.res2_kw)} MW</b><span>bugün {n(c.day.res2_kwh / 1000, 1)} MWh · {n(snap.weather.wind_ms)} m/s</span></button>
        <button className="scencard" onClick={() => onPick({ type: 'asset', id: 'DGKÇS-1' })}><span>DGKÇS-1 · {n(c.plant_rated_kw / 1000, 0)} MW doğalgaz santrali</span><b style={{ fontFamily: 'IBM Plex Mono', fontSize: 20, color: '#ff9b6b' }}>{MW(c.plant_kw)} MW</b><span>bugün {n(c.day.plant_kwh / 1000, 1)} MWh · CO₂ {n(c.day.co2_kg / 1000, 1)} t</span></button>
      </div>
      <Panel title="Şehir · son 24 saat" right={<span>tek eksen · MW</span>}>
        <LineChart
          xs={xs}
          unit="MW"
          height={180}
          xFmt={hfmt}
          yFmt={(v) => n(v, 0)}
          series={[
            { name: 'Şehir tüketimi', color: COL.load, values: H.map((x) => (x.city_load_kw ?? 0) / 1000) },
            { name: 'Yenilenebilir', color: COL.green, values: H.map((x) => (x.city_renew_kw ?? 0) / 1000) },
            { name: 'Doğalgaz (DGKÇS-1)', color: COL.solar, values: H.map((x) => (x.plant_kw ?? 0) / 1000) },
          ]}
        />
      </Panel>
      <Panel title="CO₂ salımı · son 24 saat" right={<span>bugün {n(c.day.co2_kg / 1000, 1)} t · yenilenebilir sayesinde önlenen {n(c.day.co2_avoided_avg_kg / 1000, 1)}–{n(c.day.co2_avoided_kg / 1000, 1)} t</span>}>
        <LineChart xs={xs} unit="t/sa" height={120} xFmt={hfmt} yMin={0} yFmt={(v) => n(v, 1)} series={[{ name: 'CO₂', color: COL.solar, values: H.map((x) => (x.co2_kg_h ?? 0) / 1000) }]} />
        <div className="note">Bölge: {c.region}. Katsayılar kaynaklıdır: doğalgaz {n(c.ef_gas * 1000, 0)} g CO₂/kWh (IPCC AR5 doğrudan salım medyanı, IPCC 2006 ile çapraz kontrol), şebeke {n(c.ef_grid * 1000, 1)} g CO₂e/kWh (EEA, EU-27, 2024). "Önlenen" bir aralıktır: alt sınır yenilenebilirin AB şebeke ortalamasının, üst sınır marjinal doğalgaz santralinin yerini aldığı varsayımı. Yaşam döngüsü salımı dahil değil. Kaynakça ve sınırlar: Araştırma özeti.</div>
      </Panel>
      <div className="note">Çamlık topluluk tesisleri</div>
      <div className="grid3">
        <button className="scencard" onClick={() => onPick({ type: 'asset', id: 'GES-1' })}><span>GES-1 · {T.ges_kwp} kWp güneş tarlası</span><b className="am" style={{ fontFamily: 'IBM Plex Mono', fontSize: 20 }}>{kw(T.ges_kw)}</b><span>bugün {kwh(D.ges_kwh)} · ışınım {n(snap.weather.poa, 0)} W/m²</span></button>
        <button className="scencard" onClick={() => onPick({ type: 'asset', id: 'RES-1' })}><span>RES-1 · {T.res_rated_kw} kW rüzgâr türbini</span><b className="vi" style={{ fontFamily: 'IBM Plex Mono', fontSize: 20 }}>{kw(T.res_kw)}</b><span>bugün {kwh(D.res_kwh)} · rüzgâr {n(snap.weather.wind_ms)} m/s</span></button>
        <button className="scencard" onClick={() => onPick({ type: 'asset', id: 'BAT' })}><span>Topluluk bataryası · {T.cbat_cap} kWh</span><b className="ok" style={{ fontFamily: 'IBM Plex Mono', fontSize: 20 }}>%{n(T.cbat_pct, 0)}</b><span>{T.cbat_kw > 0.1 ? `şarj ${kw(T.cbat_kw)}` : T.cbat_kw < -0.1 ? `deşarj ${kw(-T.cbat_kw)}` : 'beklemede'}</span></button>
      </div>
      <Panel title="Çamlık üretimi · son 24 saat (5 dk örnek)" right={<span>çatı toplamı bugün {kwh(D.rooftop_kwh, 0)}</span>}>
        <LineChart
          xs={xs}
          unit="kW"
          height={200}
          xFmt={hfmt}
          series={[
            { name: 'Çatı GES (20 ev)', color: COL.solar, values: H.map((x) => x.rooftop_kw) },
            { name: 'GES-1', color: COL.grid, values: H.map((x) => x.ges_kw) },
            { name: 'RES-1', color: COL.wind, values: H.map((x) => x.res_kw) },
          ]}
        />
      </Panel>
      <Panel title="Topluluk bataryası doluluğu">
        <LineChart xs={xs} unit="%" height={130} xFmt={hfmt} yMin={0} series={[{ name: 'Doluluk', color: COL.green, values: H.map((x) => x.cbat_pct) }]} />
      </Panel>
      <div className="note">Güneş: NOAA güneş konumu + açık gökyüzü ışınımı (Haurwitz), bulut düzeltmesi (Kasten-Czeplak), 30° güneye bakan panel, performans oranı 0,86 ve hücre sıcaklığı kaybı. Rüzgâr: 3/11,5/25 m/s güç eğrisi. Konum: Ankara (39,9°K). Hepsi simülasyon.</div>
    </main>
  )
}

/* ---------------- Trafo ve hatlar ---------------- */
export function LinesView({ snap, onSelect, onPick, top }: { snap: Snapshot; onSelect: (id: string) => void; onPick: (p: Pick) => void; top: ReactNode }) {
  const H = useHistory()
  const T = snap.totals
  const c = snap.city
  const feeder = (f: 'A' | 'B') => snap.homes.filter((h) => h.spec.feeder === f)
  const maxD = Math.max(1, ...c.districts.map((d) => d.load_kw))
  return (
    <main className="main scroll">
      {top}
      <div className="note">TM-1 · 154/34,5 kV trafo merkezi (şehir)</div>
      <div className="grid3">
        <button className="scencard" onClick={() => onPick({ type: 'asset', id: 'TM-1' })}><span>TM-1 yükü</span><b style={{ fontFamily: 'IBM Plex Mono', fontSize: 20 }}>{n(c.tm_mva, 2)} MVA</b><span>{c.tm_rated_mva} MVA · %{n((c.tm_mva / c.tm_rated_mva) * 100, 0)}</span></button>
        <div className="kpi"><small>Ulusal şebeke</small>{c.ctl.grid_connected ? <b className="bl">{n((c.import_kw - c.export_kw) / 1000, 2)}<u>MW</u></b> : <b className="rd">ADA<u>modu</u></b>}<div className="d">+ alım · − veriş · bugün alınan {n(c.day.import_kwh / 1000, 1)} MWh</div></div>
        <div className="kpi"><small>Karşılanamayan / kısılan</small><b className={c.unserved_kw > 1 ? 'rd' : ''}>{n(c.unserved_kw / 1000, 2)}<u>MW</u></b><div className="d">bugün {n(c.day.unserved_kwh / 1000, 2)} MWh kesinti · {n(c.day.curtailed_kwh / 1000, 2)} MWh kısma</div></div>
      </div>
      <Panel title="34,5 kV fiderleri · bölge yükleri" right={<span>kırmızı: yük atıldı</span>}>
        {c.districts.map((d) => (
          <div key={d.id} className="hbar" style={{ gridTemplateColumns: '150px 1fr 120px' }}>
            <span>{d.name}</span>
            <div className="tr"><i style={{ width: `${(d.load_kw / maxD) * 100}%`, background: d.shed > 0.001 ? 'var(--red)' : COL.grid }} /></div>
            <em>{d.load_kw >= 1000 ? `${n(d.load_kw / 1000, 2)} MW` : `${n(d.load_kw, 0)} kW`}{d.shed > 0.001 ? ` · −%${n(d.shed * 100, 0)}` : ''}</em>
          </div>
        ))}
      </Panel>
      <Panel title="Ulusal şebeke alışverişi · son 24 saat" right={<span>+ alım · − veriş</span>}>
        <LineChart xs={hx(H)} unit="MW" height={120} xFmt={hfmt} yFmt={(v) => n(v, 1)} series={[{ name: 'TM-1', color: COL.grid, values: H.map((x) => (x.city_import_kw ?? 0) / 1000) }]} />
      </Panel>
      <div className="note">TR-1 · Çamlık dağıtım trafosu (400 kVA)</div>
      <div className="grid3">
        <div className="kpi"><small>TR-1 yükü</small><b>{n(T.tr_kva)}<u>kVA · {pct(T.tr_load_pct)}</u></b><div className="d">{T.tr_rated_kva} kVA · 34,5/0,4 kV</div></div>
        <div className="kpi"><small>Kayıplar (anlık)</small><b>{n(T.tr_loss_kw + T.line_loss_kw, 2)}<u>kW</u></b><div className="d">trafo {n(T.tr_loss_kw, 2)} · hat {n(T.line_loss_kw, 2)}</div></div>
        <div className="kpi"><small>Yağ sıcaklığı (tahmini)</small><b>{n(T.tr_oil_c, 0)}<u>°C</u></b><div className="d">ortam {n(snap.weather.temp_c, 0)} °C + yük ısınması</div></div>
      </div>
      <Panel title="Trafo üzerinden akış · son 24 saat" right={<span>+ alım · − ihracat</span>}>
        <LineChart xs={hx(H)} unit="kW" height={150} xFmt={hfmt} series={[{ name: 'TR-1', color: COL.grid, values: H.map((x) => x.tr_kw) }]} />
      </Panel>
      <div className="grid2">
        {(['A', 'B'] as const).map((c) => (
          <Panel key={c} title={`Fider ${c} · ${c === 'A' ? 'E01–E10' : 'E11–E20'}`} right={<span>net {kw(c === 'A' ? T.feeder_a_kw : T.feeder_b_kw)}</span>}>
            {feeder(c).map((h) => {
              const r = h.st.residual_kw
              const w = Math.min(100, (Math.abs(r) / 6) * 100)
              return (
                <div key={h.spec.id} className="hbar" style={{ cursor: 'pointer' }} onClick={() => onSelect(h.spec.id)}>
                  <span>{h.spec.id}</span>
                  <div className="tr"><i style={{ width: `${w}%`, background: r >= 0 ? COL.green : COL.solar }} /></div>
                  <em>{r > 0.05 ? '+' : ''}{n(r, 2)} kW</em>
                </div>
              )
            })}
          </Panel>
        ))}
      </div>
      <div className="note">Hat verimi aynı fiderde 0,97, fiderler arası 0,95, tesisten eve 0,96 kabul edilir. Trafo kaybı: 0,65 kW boşta + 4,6 kW × (yük/400 kVA)². Yağ sıcaklığı ölçüm değil, yük eğrisinden tahmin.</div>
    </main>
  )
}

/* ---------------- Enerji paylaşımı ---------------- */
export function SharingView({ snap, onSelect, top }: { snap: Snapshot; onSelect: (id: string) => void; top: ReactNode }) {
  const H = useHistory()
  const T = snap.totals
  const givers = [...snap.homes].sort((a, b) => b.st.today.shared_out_kwh - a.st.today.shared_out_kwh).slice(0, 6)
  const takers = [...snap.homes].sort((a, b) => b.st.today.shared_in_kwh - a.st.today.shared_in_kwh).slice(0, 6)
  const maxG = Math.max(0.01, ...givers.map((h) => h.st.today.shared_out_kwh))
  const maxT = Math.max(0.01, ...takers.map((h) => h.st.today.shared_in_kwh))
  return (
    <main className="main scroll">
      {top}
      <div className="grid3">
        <div className="kpi"><small>Şu an paylaşılan</small><b className="ok">{n(T.shared_kw)}<u>kW</u></b><div className="d">{T.active_allocs} tahsis · η ort. {T.eta_avg ? n(T.eta_avg, 3) : '—'}</div></div>
        <div className="kpi"><small>Bugün paylaşılan</small><b>{n(T.day.shared_kwh)}<u>kWh</u></b><div className="d">evler + GES-1 + RES-1 → evler</div></div>
        <div className="kpi"><small>Kayıt defteri</small><b>{snap.ledger.tx_total}<u>tahsis</u></b><div className="d">{snap.ledger.height} blok · 15 dk'da bir</div></div>
      </div>
      <div className="grid2">
        <Panel title="Anlık tahsisler" right={<span>büyükten küçüğe</span>}>
          <table>
            <thead><tr><th>Kaynak</th><th>Alıcı</th><th className="num">Teslim</th><th className="num" style={{ textTransform: "none" }}>η</th></tr></thead>
            <tbody>
              {snap.flows.slice(0, 10).map((f) => (
                <tr key={f.from + f.to} className="click" onClick={() => onSelect(f.to)}>
                  <td>{f.from}</td><td>{f.to}</td><td className="num">{kw(f.kw, 2)}</td><td className="num">{n(f.eta, 2)}</td>
                </tr>
              ))}
              {snap.flows.length === 0 && <tr><td colSpan={4} className="mu">Şu an paylaşım yok: ya herkes kendine yetiyor ya da fazla enerji yok.</td></tr>}
            </tbody>
          </table>
        </Panel>
        <Panel title="Bugün en çok verenler / alanlar" right={<span>kWh</span>}>
          {givers.map((h) => (
            <div key={h.spec.id} className="hbar"><span>{h.spec.id}</span><div className="tr"><i style={{ width: `${(h.st.today.shared_out_kwh / maxG) * 100}%`, background: COL.green }} /></div><em>↑ {n(h.st.today.shared_out_kwh, 2)}</em></div>
          ))}
          <div style={{ height: 10 }} />
          {takers.map((h) => (
            <div key={h.spec.id} className="hbar"><span>{h.spec.id}</span><div className="tr"><i style={{ width: `${(h.st.today.shared_in_kwh / maxT) * 100}%`, background: COL.solar }} /></div><em>↓ {n(h.st.today.shared_in_kwh, 2)}</em></div>
          ))}
        </Panel>
      </div>
      <SharingImpactPanel scenario={snap.scenario.id} />
      <Panel title="Paylaşılan güç · son 24 saat">
        <LineChart xs={hx(H)} unit="kW" height={130} xFmt={hfmt} yMin={0} series={[{ name: 'Paylaşım', color: COL.green, values: H.map((x) => x.shared_kw) }]} />
      </Panel>
      <div className="note">Tahsis sırası: evin kendi güneşi → kendi aracı → kendi bataryası → komşular ve topluluk tesisleri (ihtiyaçla orantılı) → topluluk bataryası → dağıtım şebekesi. Türkiye'de evden eve doğrudan satış iddia edilmez; bu, yetkili işletmecinin kullanacağı bir karar destek modelidir.</div>
    </main>
  )
}

/* ---------------- Konsensüs ---------------- */
/** The energy-aware leader rule measured against a random honest leader on the same committees. */
function LeaderAblationPanel({ l }: { l: LeaderAblation }) {
  const day = l.aware_on_surplus_day_pct != null && l.random_on_surplus_day_pct != null
  return (
    <div style={{ marginTop: 12 }}>
      <h3 style={{ margin: '4px 0' }}>Enerji farkındalıklı lider seçimi: tek başına etkisi <span className="pill meas">ölçüldü</span></h3>
      <table>
        <thead><tr><th>Ölçü</th><th>Enerji farkındalıklı lider</th><th>Rastgele dürüst lider</th></tr></thead>
        <tbody>
          <tr><td>Lider güneş fazlası olan evde (tüm bloklar)</td><td>%{n(l.aware_on_surplus_pct, 1)}</td><td>%{n(l.random_on_surplus_pct, 1)}</td></tr>
          {day && <tr><td>Aynı, yalnız fazla olan bloklarda (gündüz, {l.surplus_blocks}/{l.blocks})</td><td className="ok">%{n(l.aware_on_surplus_day_pct!, 0)}</td><td>%{n(l.random_on_surplus_day_pct!, 0)}</td></tr>}
          <tr><td>Lider görevi (2 imza + sertifika özeti)</td><td colSpan={2}>≈ {n(l.leader_duty_us, 0)} µs/blok = Green bloğunun CPU işinin %{n(l.leader_share_pct, 3)}'i</td></tr>
          <tr><td>Kuralın kaydırdığı iş (toplam işin)</td><td colSpan={2} className="am">{n(l.work_shift_pp, 4)} yüzde puanı</td></tr>
        </tbody>
      </table>
      <div className="note" style={{ marginTop: 6 }}>
        Sonuç: kural görevi gündüz güneş fazlası olan eve kaydırır, ama lider görevi çok küçük olduğundan <b>toplam enerjiyi azaltmaz</b>. Yukarıdaki azalmanın tamamı komite boyutundan gelir; bu bilinen bir fikirdir (komite örnekleme). {l.blocks} blokluk bir simüle günde, aynı komiteler üzerinde iki kural yan yana; Ed25519 imza maliyeti bu cihazda {n(l.unit.sign_us, 0)} µs.
      </div>
    </div>
  )
}

interface RiskPt { k: number; p: number; msgs: number }
export function ConsensusView({ snap, top }: { snap: Snapshot; top: ReactNode }) {
  const c = snap.consensus
  const [risk, setRisk] = useState<RiskPt[]>([])
  const [exp, setExp] = useState<ExpStatus | null>(null)
  const [blocks, setBlocks] = useState(LOCAL ? 10 : 20)
  const [err, setErr] = useState('')
  useEffect(() => {
    apiFetch('/api/consensus/risk').then((r) => r.json()).then((d) => setRisk(d.points)).catch(() => {})
  }, [c.n, c.m])
  useEffect(() => {
    let id = 0
    const poll = () =>
      apiFetch('/api/consensus/experiment')
        .then((r) => r.json())
        .then((d: ExpStatus) => {
          setExp(d)
          if (d.running) id = window.setTimeout(poll, 600)
        })
        .catch(() => {})
    poll()
    return () => window.clearTimeout(id)
  }, [exp?.running])
  const run = () => {
    setErr('')
    post('/api/consensus/experiment', { blocks })
      .then(() => setExp((e) => ({ ...(e as ExpStatus), running: true, progress: 0 })))
      .catch((e) => setErr(String(e.message)))
  }
  const last = c.last
  const committee = new Set(last?.committee ?? [])
  const mal = new Set(c.malicious)
  const R = exp?.result
  const pb = c.msgs_pbft_model
  const gm = last?.messages ?? 0
  const diff = (a?: number | null, b?: number | null) => (a && b ? `−%${n((1 - b / a) * 100, 0)}` : '—')
  return (
    <main className="main scroll">
      {top}
      <div className="params">
        <div className="param">Doğrulayıcı (N)<b>{c.n}</b></div>
        <div className="param">Kötü niyetli<b>{c.m} (%{n(c.cfg.malicious_frac * 100, 0)})</b></div>
        <div className="param">Hedef risk<b>≤ {sci(c.cfg.target_risk)}</b></div>
        <div className="param">İş yükü<b>{c.cfg.txs_per_block} tx/blok</b></div>
        <div className="param">Ağ gecikmesi<b>{c.cfg.delay_min_ms}–{c.cfg.delay_max_ms} ms</b></div>
        <div className="param">Güvenlik ağırlığı<b>yalnız stake</b></div>
        <div className="param">Enerji ölçümü<b className={snap.rapl.readable ? 'ok' : 'am'}>{snap.rapl.readable ? 'RAPL açık' : 'RAPL izni yok'}</b></div>
      </div>
      <div className="grid2">
        <Panel title="Doğrulayıcı havuzu" right={<span>son blok #{snap.ledger.height}</span>}>
          <h3>Bu bloğun komitesi: k = {c.k} · lider V{String(last?.leader ?? 0).padStart(3, '0')}</h3>
          <div className="vgrid">
            {Array.from({ length: c.n }, (_, i) => {
              const cls = [committee.has(i) ? 'c' : 's', mal.has(i) ? 'm' : '', last?.leader === i ? 'l' : ''].join(' ')
              return <i key={i} className={cls} title={`V${String(i).padStart(3, '0')} · ev E${String((i % 20) + 1).padStart(2, '0')}${mal.has(i) ? ' · saldırgan (test)' : ''}${committee.has(i) ? ' · komitede' : ''}`} />
            })}
          </div>
          <div className="vlegend">
            <span><i style={{ background: 'var(--green)' }} />komitede</span>
            <span><i style={{ background: '#1d3a4a' }} />beklemede (düşük güç)</span>
            <span><i style={{ background: 'var(--red)' }} />saldırgan (test, oy vermez)</span>
            <span><i style={{ outline: '2px solid #fff', background: 'transparent' }} />lider: güneş fazlası en yüksek evdeki düğüm</span>
          </div>
          <div className="note" style={{ marginTop: 8 }}>
            Komite, blok hash'inden deterministik seçilir; herkes eşit stake taşıdığı için seçim tekdüzedir ve risk hipergeometrik dağılımla tam hesaplanır. Bu blokta komitede {last?.malicious_in_committee ?? '—'} saldırgan vardı; onay için ⌊2k/3⌋+1 = {Math.floor((2 * c.k) / 3) + 1} dürüst oy gerekir.
          </div>
        </Panel>
        <Panel title="Güvenlik ↔ maliyet" right={<span className="pill calc">hesaplandı</span>}>
          <div className="note">Komitenin ele geçirilme olasılığı (en az ⌈k/3⌉ saldırgan), log ölçek</div>
          <LineChart xs={risk.map((p) => p.k)} unit="" height={128} log xFmt={(x) => `k=${Math.round(x)}`} marker={{ x: c.k, label: `k=${c.k}` }} series={[{ name: 'risk', color: 'var(--red)', values: risk.map((p) => p.p) }]} />
          <div className="note" style={{ marginTop: 6 }}>Blok başına mesaj (model)</div>
          <LineChart xs={risk.map((p) => p.k)} unit="mesaj" height={110} xFmt={(x) => `k=${Math.round(x)}`} yFmt={(v) => `${n(v / 1000, 0)}k`} marker={{ x: c.k, label: `${n(risk.find((p) => p.k === c.k)?.msgs ?? 0, 0)}` }} series={[{ name: 'mesaj', color: COL.grid, values: risk.map((p) => p.msgs) }]} />
        </Panel>
      </div>
      <Panel
        title="Karşılaştırma · aynı iş yükü, aynı doğrulayıcı havuzu"
        right={
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <select className="btn" value={blocks} onChange={(e) => setBlocks(+e.target.value)} disabled={exp?.running}>
              {(LOCAL ? [6, 10, 20] : [6, 10, 20, 50]).map((b) => <option key={b} value={b}>{b} blok</option>)}
            </select>
            <button className="btn primary" onClick={run} disabled={exp?.running}>{exp?.running ? `çalışıyor %${n((exp.progress ?? 0) * 100, 0)}` : 'Deneyi çalıştır'}</button>
            <button className="btn" onClick={() => openReport('/api/report/konsensus.pdf')}>PDF rapor</button>
          </span>
        }
      >
        {exp?.running && <div className="progress" style={{ margin: '8px 0' }}><i style={{ width: `${exp.progress * 100}%` }} /></div>}
        {err && <div className="note rd">{err}</div>}
        <table style={{ marginTop: 6 }}>
          <thead><tr><th>Metrik</th><th>PBFT referans (n={c.n})</th><th>GreenConsensus (k={c.k})</th><th>Fark</th><th>Kaynak</th></tr></thead>
          <tbody>
            <tr><td>Blok başına mesaj</td><td>{n(R?.pbft.messages_per_block ?? pb, 0)}</td><td>{n(R?.green.messages_per_block ?? gm, 0)}</td><td className="ok">{diff(R?.pbft.messages_per_block ?? pb, R?.green.messages_per_block ?? gm)}</td><td><span className="pill calc">sayıldı</span></td></tr>
            <tr><td>Komite başarısızlık olasılığı</td><td>0 (n &gt; 3m)</td><td>{sci(c.p_fail)}</td><td>—</td><td><span className="pill calc">hipergeometrik</span></td></tr>
            <tr><td>İmza doğrulama / blok</td><td>{R ? n(R.pbft.verifications_per_block, 0) : '—'}</td><td>{R ? n(R.green.verifications_per_block, 0) : '—'}</td><td className="ok">{diff(R?.pbft.verifications_per_block, R?.green.verifications_per_block)}</td><td>{R ? <span className="pill meas">Ed25519 · sayıldı</span> : <span className="pill wait">deney çalıştırılınca</span>}</td></tr>
            <tr><td>CPU süresi / blok</td><td>{R ? `${n(R.pbft.cpu_ms_per_block, 1)} ms` : '—'}</td><td>{R ? `${n(R.green.cpu_ms_per_block, 1)} ms` : '—'}</td><td className="ok">{diff(R?.pbft.cpu_ms_per_block, R?.green.cpu_ms_per_block)}</td><td>{R ? <span className="pill meas">bu bilgisayarda ölçüldü</span> : <span className="pill wait">deney çalıştırılınca</span>}</td></tr>
            <tr><td>CPU paket enerjisi / blok</td><td>{R?.pbft.energy_j_per_block != null ? `${n(R.pbft.energy_j_per_block, 3)} J` : '—'}</td><td>{R?.green.energy_j_per_block != null ? `${n(R.green.energy_j_per_block, 3)} J` : '—'}</td><td className="ok">{diff(R?.pbft.energy_j_per_block, R?.green.energy_j_per_block)}</td><td>{R?.rapl.readable ? <span className="pill meas">RAPL ölçümü</span> : <span className="pill wait">RAPL izni gerekli</span>}</td></tr>
            <tr><td>Finalite gecikmesi (ort. / p95)</td><td>{R ? `${n(R.pbft.latency_ms_mean, 0)} / ${n(R.pbft.latency_ms_p95, 0)} ms` : '—'}</td><td>{R ? `${n(R.green.latency_ms_mean, 0)} / ${n(R.green.latency_ms_p95, 0)} ms` : '—'}</td><td>{R && R.green.latency_ms_mean && R.pbft.latency_ms_mean ? `${R.green.latency_ms_mean > R.pbft.latency_ms_mean ? '+' : '−'}${n(Math.abs(R.green.latency_ms_mean - R.pbft.latency_ms_mean), 0)} ms` : '—'}</td><td><span className="pill model">simüle ağ gecikmesi</span></td></tr>
            <tr><td>Onaylanan blok</td><td>{R ? pct(R.pbft.finalized_pct) : '—'}</td><td>{R ? pct(R.green.finalized_pct) : '—'}</td><td>—</td><td>{R ? <span className="pill meas">sayıldı</span> : <span className="pill wait">deney çalıştırılınca</span>}</td></tr>
          </tbody>
        </table>
        {R && <LeaderAblationPanel l={R.leader} />}
        {R && <BaselinesPanel r={R} />}
        <ScalePanel ready={!!R} />
        {LOCAL && (
          <div className="note" style={{ marginTop: 8 }}>
            Bu deney <b>bu cihazda, tarayıcıda (WebAssembly)</b> çalışır: aynı Rust kodu, ama sunucudaki yerel ölçümden birkaç kat yavaş (10 blok yaklaşık yarım dakika) ve süreler bu cihazın hızına bağlıdır. Tarayıcıdan RAPL okunamaz, bu yüzden enerji ölçülemez; azalma yüzdesi (dönüşümlü kümelerle eşleştirilmiş) cihazlar arasında karşılaştırılabilir, mutlak ms değerleri değildir.
          </div>
        )}
        <div className="note" style={{ marginTop: 8 }}>
          {R ? `Son deney: ${exp?.started_at} · ${R.blocks} blok · ${R.signature}. ` : ''}
          {R?.cpu_reduction_pct ? `CPU süresi azalması (GreenConsensus, PBFT'ye göre, eşleşmiş ${R.cpu_reduction_pct.n} küme): −%${n(R.cpu_reduction_pct.mean, 1)} ± ${n(R.cpu_reduction_pct.ci95, 1)} (%95 güven aralığı). ` : ''}
          {R?.energy_reduction_pct ? `Enerji azalması (RAPL): −%${n(R.energy_reduction_pct.mean, 1)} ± ${n(R.energy_reduction_pct.ci95, 1)}. ` : ''}
          {snap.rapl.readable ? 'RAPL sayaçları okunuyor; enerji boşta tüketim düşülmeden ve düşülerek PDF raporda verilir.' : <>Enerji ölçümü için RAPL okuma izni gerekir: <code>{snap.rapl.hint}</code> (yeniden başlatınca sıfırlanır). İzin yokken enerji satırı boş kalır; tahmin yazılmaz.</>}
          {' '}GreenConsensus'ta sertifikanın komite dışındaki düğümlere ek bir ağ adımıyla gitmesi gecikmeyi biraz artırır; bu bir ödünleşimdir ve gizlenmez. Ölçüm tek bilgisayarda yapılır, gerçek dağıtık ağı temsil etmez.
        </div>
      </Panel>
      <SecurityPanel />
    </main>
  )
}

/* ---------------- Kayıt defteri ---------------- */
interface FullBlock { height: number; time: string; hash: string; prev_hash: string; kwh_total: number; txs: Tx[]; consensus: { k: number; leader: number; messages: number; latency_ms: number | null; finalized: boolean; malicious_in_committee: number } | null }
export function LedgerView({ snap, top }: { snap: Snapshot; top: ReactNode }) {
  const [blocks, setBlocks] = useState<FullBlock[]>([])
  const [ver, setVer] = useState<{ ok: boolean; first_bad: number | null; blocks: number; tip: string } | null>(null)
  const h = snap.ledger.height
  useEffect(() => {
    apiFetch('/api/ledger').then((r) => r.json()).then((d) => setBlocks(d.blocks)).catch(() => {})
  }, [h])
  const verify = () => apiFetch('/api/ledger/verify').then((r) => r.json()).then(setVer)
  const fuji = useContext(FujiContext)
  return (
    <main className="main">
      {top}
      <div className="top" style={{ marginTop: -4 }}>
        <div className="sub">Her 15 simüle dakikada bir blok: tahsisler + önceki bloğun hash'i → SHA-256. Zincir bu sayfada tutulur; blok özetleri kendiliğinden Avalanche Fuji test ağına yazılır.</div>
        <div className="ctrl">
          {ver && <span className={ver.ok ? 'ok' : 'rd'} style={{ fontSize: 12 }}>{ver.ok ? `✓ ${ver.blocks} blok doğrulandı · uç ${short(ver.tip)}` : `✗ ${ver.first_bad}. blok bozuk`}</span>}
          <button className="btn primary" onClick={verify}>Zinciri doğrula</button>
        </div>
      </div>
      <FujiPanel blocks={blocks} />
      <div className="panel tablewrap">
        {blocks.map((b) => (
          <details key={b.height} className="blk">
            <summary>
              <b style={{ width: 70 }}>#{b.height}</b>
              <span style={{ width: 130 }} className="mu">{b.time}</span>
              <span style={{ width: 90 }}>{b.txs.length} tahsis</span>
              <span style={{ width: 90 }}>{kwh(b.kwh_total, 2)}</span>
              <span className="hash">{short(b.hash)}</span>
              <span className="mu">← {short(b.prev_hash)}</span>
              {fuji.times[b.hash] > 0 && <span className="ok" title={`Fuji kaydı: ${new Date(fuji.times[b.hash] * 1000).toLocaleString('tr-TR')}`}>✓ Fuji</span>}
              {b.consensus && <span className={b.consensus.finalized ? 'ok' : 'rd'} style={{ marginLeft: 'auto' }}>komite {b.consensus.k - b.consensus.malicious_in_committee}/{b.consensus.k} · lider V{String(b.consensus.leader).padStart(3, '0')} · {n(b.consensus.messages, 0)} mesaj</span>}
            </summary>
            <div style={{ padding: '8px 0 4px 70px' }}>
              <div className="note" style={{ fontFamily: 'IBM Plex Mono', wordBreak: 'break-all' }}>hash {b.hash}<br />önceki {b.prev_hash}</div>
              <table style={{ marginTop: 6 }}>
                <tbody>
                  {b.txs.map((t) => (
                    <tr key={t.id}><td>#{t.id}</td><td>{t.from} → {t.to}</td><td className="num">gönderilen {n(t.kwh_sent, 3)} kWh</td><td className="num">teslim {n(t.kwh_delivered, 3)} kWh</td><td className="num">η {n(t.eta, 3)}</td></tr>
                  ))}
                  {b.txs.length === 0 && <tr><td colSpan={5} className="mu">Bu blokta tahsis yok.</td></tr>}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </div>
    </main>
  )
}

/* ---------------- Senaryolar ---------------- */
export function ScenariosView({ snap, top }: { snap: Snapshot; top: ReactNode }) {
  useHistory(10000)
  const list = scenarios()
  const t = snap.time
  return (
    <main className="main scroll">
      {top}
      <div className="grid2">
        {(list.length ? list : [snap.scenario]).map((s) => (
          <button key={s.id} className={`scencard ${s.id === snap.scenario.id ? 'on' : ''}`} onClick={() => api.control({ scenario: s.id })}>
            <b>{s.name}</b>
            <span>{s.desc}</span>
            {s.id === snap.scenario.id && <span className="ok">● etkin</span>}
          </button>
        ))}
      </div>
      <Panel title="Olaylar ve operatör kontrolleri" right={<span>şehir katmanı · anında etkili</span>}>
        <div className="grid3" style={{ marginTop: 10 }}>
          {([
            ['plant_enabled', 'DGKÇS-1 santral arızası', 'Doğalgaz santrali devreden çıkar; açığı ulusal şebeke kapatır.', true],
            ['grid_connected', 'Ulusal şebeke kesintisi', 'Şehir ada moduna geçer; arz yetmezse önce OSB, sonra plazalar yük atar.', true],
            ['ges2_enabled', 'GES-2 arızası', 'Şehir güneş tarlası devre dışı.', true],
            ['res2_enabled', 'RES-2 bakımda', 'Rüzgâr çiftliği durur.', true],
            ['demand_response', 'OSB talep yönetimi', 'Fabrika yükünün %25\'i doğalgaz saatlerinden yenilenebilir saatlere kaydırılır.', false],
            ['smart_ev', 'AVM akıllı şarj', 'Şarj istasyonu yükünün yarısı güneş saatlerine kaydırılır.', false],
          ] as const).map(([k, title, desc, inverted]) => {
            const v = snap.city.ctl[k] as boolean
            const active = inverted ? !v : v
            return (
              <button key={k} className={`scencard ${active ? 'on' : ''}`} onClick={() => cityCtl({ [k]: !v })}>
                <b>{title}</b>
                <span>{desc}</span>
                <span className={active ? (inverted ? 'rd' : 'ok') : 'mu'}>{active ? '● etkin — kapatmak için tıkla' : '○ etkin değil — başlatmak için tıkla'}</span>
              </button>
            )
          })}
        </div>
        <label className="field" style={{ marginTop: 12, maxWidth: 420 }}>DGKÇS-1 üst sınırı: {n(snap.city.ctl.plant_max_kw / 1000, 0)} MW (kurulu {n(snap.city.plant_rated_kw / 1000, 0)} MW)
          <input type="range" min={0} max={snap.city.plant_rated_kw} step={1000} value={snap.city.ctl.plant_max_kw} onChange={(e) => cityCtl({ plant_max_kw: +e.target.value })} />
        </label>
        <div className="note" style={{ marginTop: 8 }}>Kaydırılan enerji bekleyen talep olarak tutulur ({n(snap.city.backlog_kwh, 0)} kWh) ve yenilenebilir fazlası olunca tüketilir. Bugün kaydırılan: {n(snap.city.day.shifted_kwh / 1000, 2)} MWh · karşılanamayan: {n(snap.city.day.unserved_kwh / 1000, 2)} MWh.</div>
      </Panel>
      <Panel title="Zaman">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
          <button className={`btn ${t.paused ? 'on' : ''}`} onClick={() => api.control({ paused: !t.paused })}>{t.paused ? '▶ devam' : '❚❚ duraklat'}</button>
          {[1, 10, 60, 600].map((s) => <button key={s} className={`btn ${t.speed === s ? 'on' : ''}`} onClick={() => api.control({ speed: s, paused: false })}>{s}×</button>)}
          <button className="btn" onClick={() => api.control({ reset: true })}>Bu oturumu baştan başlat (13:40)</button>
        </div>
        <div className="note" style={{ marginTop: 8 }}>Simüle saat {t.date} {t.clock} · gün doğumu {t.sunrise} · gün batımı {t.sunset}. 1× gerçek zaman, 60× bir saniyede bir dakika, 600× bir saniyede on dakika. Senaryo hava koşullarını değiştirir; evlerin durumu korunur. {LOCAL ? ' Bu simülasyon yalnızca bu sayfada, tarayıcınızda çalışır: yaptığınız hiçbir değişiklik başka ziyaretçilerin simülasyonunu etkilemez, onlarınki de sizinkini. Sayfayı yenilediğinizde ya da kapattığınızda simülasyon baştan başlar.' : ' Bu simülasyon yalnızca bu cihaza aittir: yaptığınız hiçbir değişiklik başka ziyaretçilerin simülasyonunu etkilemez, onlarınki de sizinkini. Sekmeyi kapatınca zaman durur, geri döndüğünüzde kaldığınız yerden devam eder (uzun süre boş kalan oturum silinir).'}</div>
      </Panel>
    </main>
  )
}

/* ---------------- Raporlar ---------------- */
export function ReportsView({ snap, homeId, top }: { snap: Snapshot; homeId: string; top: ReactNode }) {
  const [hid, setHid] = useState(homeId)
  const open = (k: string) => openReport(`/api/report/${k}.pdf`)
  return (
    <main className="main scroll">
      {top}
      <div className="grid3">
        <button className="scencard" onClick={() => open('gunluk')}><b>Günlük şebeke özeti</b><span>Üretim, tüketim, paylaşım, 24 saatlik grafik, 20 evin tablosu, AB katsayılı CO₂ bölümü ve kaynakça.</span><span className="ok">PDF aç ›</span></button>
        <button className="scencard" onClick={() => open('ozet')}><b>Proje özeti ve kaynakça</b><span>Araştırma sorusu, problem, çözüm, vaat–kanıt tablosu, AB'ye uyarlanmış CO₂ katsayıları, sınırlar ve doğrulama notlu kaynakça.</span><span className="ok">PDF aç ›</span></button>
        <button className="scencard" onClick={() => open('konsensus')}><b>Konsensüs deney raporu</b><span>Araştırma sorusunun cevabı, vaat–kanıt tablosu, yöntem, komite–risk–mesaj tablosu, ölçümler, sınırlar ve kaynakça.</span><span className="ok">PDF aç ›</span></button>
        <div className="scencard">
          <b>Ev enerji raporu</b>
          <span>Ekipman, bugünkü enerji, cihaz durumu ve o eve ait tahsisler.</span>
          <span style={{ display: 'flex', gap: 6 }}>
            <select className="btn" value={hid} onChange={(e) => setHid(e.target.value)}>{snap.homes.map((h) => <option key={h.spec.id}>{h.spec.id}</option>)}</select>
            <button className="btn primary" onClick={() => open(`ev-${hid}`)}>PDF aç</button>
          </span>
        </div>
      </div>
      <div className="note">Raporlar Rust sunucusunda (printpdf) o anki simülasyon durumundan anında üretilir; Türkçe karakterler için DejaVu Sans gömülüdür. Her raporun altında simülasyon olduğu yazar.</div>
    </main>
  )
}

/* ---------------- Ayarlar ---------------- */
export function SettingsView({ snap, top }: { snap: Snapshot; top: ReactNode }) {
  const cfg = snap.consensus.cfg
  const [f, setF] = useState(() => ({ ...cfg, malicious_pct: cfg.malicious_frac * 100 }))
  const [msg, setMsg] = useState('')
  const kPreview = useMemo(() => {
    // client-side preview of the committee size the engine will choose
    const N = Math.round(f.n)
    const M = Math.round((N * f.malicious_pct) / 100)
    const lf = [0]
    for (let i = 1; i <= N; i++) lf[i] = lf[i - 1] + Math.log(i)
    const lc = (a: number, b: number) => (b < 0 || b > a ? -Infinity : lf[a] - lf[b] - lf[a - b])
    const pf = (k: number) => {
      let p = 0
      for (let x = Math.ceil(k / 3); x <= Math.min(k, M); x++) if (k - x <= N - M) p += Math.exp(lc(M, x) + lc(N - M, k - x) - lc(N, k))
      return p
    }
    for (let k = 4; k <= N; k++) if (pf(k) <= f.target_risk) return k
    return N
  }, [f.n, f.malicious_pct, f.target_risk])
  const save = () => {
    setMsg('')
    post('/api/consensus/config', { n: Math.round(f.n), malicious_frac: f.malicious_pct / 100, target_risk: f.target_risk, delay_min_ms: f.delay_min_ms, delay_max_ms: f.delay_max_ms, txs_per_block: Math.round(f.txs_per_block) })
      .then(() => setMsg('Kaydedildi. Yeni bloklar bu parametrelerle onaylanacak.'))
      .catch((e) => setMsg(String(e.message)))
  }
  return (
    <main className="main scroll">
      {top}
      <Panel title="Konsensüs parametreleri">
        <div className="grid3" style={{ marginTop: 10 }}>
          <label className="field">Doğrulayıcı sayısı (N)<input type="number" min={4} max={400} value={f.n} onChange={(e) => setF({ ...f, n: +e.target.value })} /></label>
          <label className="field">Kötü niyetli oranı (%)<input type="number" min={0} max={33} value={f.malicious_pct} onChange={(e) => setF({ ...f, malicious_pct: +e.target.value })} /></label>
          <label className="field">Hedef risk
            <select value={f.target_risk} onChange={(e) => setF({ ...f, target_risk: +e.target.value })}>
              {[1e-3, 1e-6, 1e-9, 1e-12].map((r) => <option key={r} value={r}>≤ {sci(r)}</option>)}
            </select>
          </label>
          <label className="field">Ağ gecikmesi alt (ms)<input type="number" value={f.delay_min_ms} onChange={(e) => setF({ ...f, delay_min_ms: +e.target.value })} /></label>
          <label className="field">Ağ gecikmesi üst (ms)<input type="number" value={f.delay_max_ms} onChange={(e) => setF({ ...f, delay_max_ms: +e.target.value })} /></label>
          <label className="field">İş yükü (tx/blok)<input type="number" value={f.txs_per_block} onChange={(e) => setF({ ...f, txs_per_block: +e.target.value })} /></label>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12 }}>
          <button className="btn primary" onClick={save}>Kaydet</button>
          <span className="note">Bu ayarlarla seçilecek komite: <b style={{ color: 'var(--c-text)' }}>k = {kPreview}</b> / {Math.round(f.n)}</span>
          {msg && <span className="note ok">{msg}</span>}
        </div>
      </Panel>
      <Panel title="Simülasyon hakkında">
        <div className="note" style={{ marginTop: 6 }}>
          Motor: Rust (crates/gc-core), 30 sn'lik alt adımlarla ilerler; sunucu (crates/gc-server, axum) durumu 250 ms'de bir SSE ile yayınlar. Ev profilleri seed 7'den üretilir; E07 ve E11 sabittir. Tüm değerler simülasyondur: gerçek elektrik aktarımı, gerçek tasarruf veya gerçek blockchain ağı yoktur. Ölçülen tek fiziksel değer, konsensüs deneyinde RAPL ile okunan CPU enerjisidir.
        </div>
      </Panel>
    </main>
  )
}
