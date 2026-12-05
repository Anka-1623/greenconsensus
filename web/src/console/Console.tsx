// Right screen: the grid operator console.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, cityCtl, type Conn } from '../api'
import { kw, kwh, n, pct, short } from '../format'
import { skyWord } from '../three/skyModel'
import { signalMode, trafficWord } from '../three/trafficMode'
import { Grid3D, type Glide } from '../three/View3D'
import { GridDiagram } from './GridDiagram'
import { JuryTour } from './JuryTour'
import { STEPS, sunniestHome } from './tourSteps'
import type { Building, Pick, Snapshot } from '../types'
import { ProjectView } from './ProjectView'
import { ConsensusView, HomesView, LedgerView, LinesView, PlantsView, ReportsView, ScenariosView, SettingsView, SharingView } from './views'
import { LOCAL } from '../engine/local'
import { apiFetch, openReport } from '../session'

export type ViewId = 'project' | 'overview' | 'map' | 'homes' | 'plants' | 'lines' | 'sharing' | 'consensus' | 'ledger' | 'scenarios' | 'reports' | 'settings'

const NAV: ([ViewId, string] | string)[] = [
  ['overview', 'Genel bakış'],
  ['map', 'Şebeke haritası'],
  ['homes', 'Evler'],
  ['plants', 'Üretim tesisleri'],
  ['lines', 'Trafo ve hatlar'],
  ['sharing', 'Enerji paylaşımı'],
  'Teknik',
  ['project', 'Araştırma özeti'],
  ['consensus', 'Konsensüs'],
  ['ledger', 'Kayıt defteri'],
  ['scenarios', 'Senaryolar'],
  'Çıktılar',
  ['reports', 'Raporlar (PDF)'],
  ['settings', 'Ayarlar'],
]

const ICON: Record<ViewId, string> = {
  project: 'M3 2h9v11H3zM5.5 6.5l1.5 1.5 3-3M5.5 10.5h4',
  overview: 'M2 2h5v5H2zM8 2h5v5H8zM2 8h5v5H2zM8 8h5v5H8z',
  map: 'M1.5 3.5l4-1.5 4 1.5 4-1.5v9.5l-4 1.5-4-1.5-4 1.5zM5.5 2v9.5M9.5 3.5V13',
  homes: 'M2 7l5.5-4.5L13 7v6H2zM6 13V9.5h3V13',
  plants: 'M2 13h11M3 9l2-5h5l2 5zM4 6.5h7',
  lines: 'M7.5 1.5v12M3 4.5h9M4 4.5l-1.5 4M11 4.5l1.5 4',
  sharing: 'M2 5h9l-2.5-2.5M13 10H4l2.5 2.5',
  consensus: 'M7.5 2l5 3v5l-5 3-5-3V5zM7.5 7.5l5-2.5M7.5 7.5V13M7.5 7.5l-5-2.5',
  ledger: 'M3 2h9v11H3zM5.5 5h4M5.5 7.5h4M5.5 10h2.5',
  scenarios: 'M7.5 13a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM7.5 4.5v3l2 1.5',
  reports: 'M4 1.5h5l3 3v9H4zM9 1.5v3h3M6 8.5h4M6 10.5h4',
  settings: 'M7.5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7.5 1.5v2M7.5 11.5v2M1.5 7.5h2M11.5 7.5h2M3.3 3.3l1.4 1.4M10.3 10.3l1.4 1.4M3.3 11.7l1.4-1.4M10.3 4.7l1.4-1.4',
}

const TITLES: Record<ViewId, string> = {
  project: 'Araştırma özeti · problem, çözüm, kanıt',
  overview: 'Genel bakış',
  map: 'Şebeke haritası · tek hat şeması',
  homes: 'Evler',
  plants: 'Üretim tesisleri',
  lines: 'Trafo ve hatlar',
  sharing: 'Enerji paylaşımı',
  consensus: 'Konsensüs laboratuvarı',
  ledger: 'Kayıt defteri',
  scenarios: 'Senaryolar',
  reports: 'Raporlar (PDF)',
  settings: 'Ayarlar',
}

export function TopBar({ snap, title, go, tour }: { snap: Snapshot; title: string; go: (v: ViewId) => void; tour?: () => void }) {
  const t = snap.time
  const speed = (s: number) => api.control({ speed: s, paused: false })
  return (
    <div className="top">
      <div>
        <h1>{title}</h1>
        <div className="sub">Çamlık Mikro Şebekesi · {t.date} {t.clock} (simüle saat)</div>
      </div>
      <div className="ctrl">
        {tour && <button className="btn tour-go" onClick={tour} title="Altı adımda konsolu gezdirir: şehir, mahalle, paylaşım, kayıt defteri, konsensüs, cevap. Simülasyona dokunmaz.">▶ Jüri turu</button>}
        <button className={`btn ${t.paused ? 'on' : ''}`} onClick={() => api.control({ paused: !t.paused })} aria-label={t.paused ? 'devam' : 'duraklat'}>
          {t.paused ? '▶' : '❚❚'}
        </button>
        {[1, 60, 600].map((s) => (
          <button key={s} className={`btn ${!t.paused && t.speed === s ? 'on' : ''}`} onClick={() => speed(s)}>
            {s}×
          </button>
        ))}
        <button className="btn" onClick={() => go('scenarios')}>Senaryo: {snap.scenario.name}</button>
      </div>
    </div>
  )
}

const mw = (kw: number, d = 2) => (Math.abs(kw) >= 1000 ? `${n(kw / 1000, d)} MW` : `${n(kw, 0)} kW`)

function Kpis({ snap }: { snap: Snapshot }) {
  const c = snap.city
  const renew = c.rooftop_kw + c.ges2_kw + c.res2_kw + snap.totals.rooftop_kw + snap.totals.ges_kw + snap.totals.res_kw
  const osb = c.districts.find((d) => d.id === 'osb')?.load_kw ?? 0
  const grid = c.import_kw - c.export_kw
  return (
    <div className="kpis">
      <div className="kpi"><small>Şehir tüketimi</small><b>{n(c.load_kw / 1000 + snap.totals.load_kw / 1000, 2)}<u>MW</u></b><div className="d">OSB {mw(osb)} · Çamlık {n(snap.totals.load_kw, 0)} kW</div></div>
      <div className="kpi"><small>Yenilenebilir üretim</small><b className="ok">{n(renew / 1000, 2)}<u>MW</u></b><div className="d">GES-2 {mw(c.ges2_kw, 1)} · RES-2 {mw(c.res2_kw, 1)} · çatılar {mw(c.rooftop_kw + snap.totals.rooftop_kw, 1)}</div></div>
      <div className="kpi"><small>DGKÇS-1 · doğalgaz</small><b style={{ color: '#ff9b6b' }}>{n(c.plant_kw / 1000, 2)}<u>MW</u></b><div className="d">kapasitenin %{n((c.plant_kw / c.plant_rated_kw) * 100, 0)}'i · fosil</div></div>
      <div className="kpi"><small>CO₂ salımı</small><b>{n(c.co2_kg_h / 1000, 2)}<u>t/sa</u></b><div className="d">bugün {n(c.day.co2_kg / 1000, 1)} t · önlenen {n(c.day.co2_avoided_avg_kg / 1000, 1)}–{n(c.day.co2_avoided_kg / 1000, 1)} t</div></div>
      <div className="kpi"><small>Ulusal şebeke (TM-1)</small>{c.ctl.grid_connected ? <b className="bl">{n(grid / 1000, 2)}<u>MW</u></b> : <b className="rd">ADA<u>modu</u></b>}<div className="d">{!c.ctl.grid_connected ? 'bağlantı kesik' : grid > 1 ? 'şebekeden alınıyor' : grid < -1 ? 'şebekeye veriliyor' : 'dengede'} · Çamlık {c.camlik_kw > 0 ? 'alıyor' : 'veriyor'} {n(Math.abs(c.camlik_kw), 0)} kW</div></div>
    </div>
  )
}

/** The weather the engine is simulating; the 3D sky follows it. */
function WeatherTag({ snap }: { snap: Snapshot }) {
  const w = snap.weather
  return (
    <span className="tag" title={`Motorun hava modeli: ${skyWord(w.cloud).toLocaleLowerCase('tr')}, bulutluluk %${n(w.cloud * 100, 0)}, rüzgâr ${n(w.wind_ms)} m/s, ${n(w.temp_c, 0)} °C. Işık ve bulut miktarı buna uyar; bulutların yeri ve yönü süslemedir, yağış modellenmez.`}>
      bulut %{n(w.cloud * 100, 0)} · {n(w.wind_ms, 0)} m/s
    </span>
  )
}

/** Road traffic and what the signals are doing. A model of the day: it never enters the energy balance. */
function TrafficTag({ snap }: { snap: Snapshot }) {
  const c = snap.city
  const mode = signalMode(snap.time.h, c.unserved_kw)
  return (
    <>
      <span className="tag" title="Gün saatine ve hafta içi/sonuna bağlı bir trafik modeli (varsayım). Yalnızca haritadaki araçları belirler, enerji hesabına girmez.">
        trafik %{n((c.traffic ?? 0) * 100, 0)} · {trafficWord(c.traffic ?? 0)}
      </span>
      {mode === 'night' && <span className="tag" title="Gece trafik ışıkları sarı yanıp söner; araçlar kavşaklarda sırayla geçer.">ışıklar: sarı yanıp söner</span>}
      {mode === 'blackout' && <span className="tag down" title="Şebeke yükü karşılayamıyor: trafik ışıkları söndü, kavşaklar sırayla geçiliyor.">ışıklar söndü · elektrik kesintisi</span>}
    </>
  )
}

function MapPanel({ snap, selected, onPick, conn, big, glide }: { snap: Snapshot; selected: Pick; onPick: (p: Pick) => void; conn: Conn; big?: boolean; glide?: Glide }) {
  const [reset, setReset] = useState(0)
  return (
    <div className="map">
      <Grid3D snap={snap} selected={selected} onPick={onPick} resetKey={reset} glide={glide} />
      <div className="maptools">
        <button className="btn" onClick={() => setReset((r) => r + 1)}>Görünümü sıfırla</button>
        <span className={`tag ${conn === 'live' ? 'live' : 'down'}`}>{conn === 'live' ? 'canlı · simülasyon' : 'motor bağlantısı yok'}</span>
        <WeatherTag snap={snap} />
        <TrafficTag snap={snap} />
      </div>
      <div className="maplegend">
        <span><i style={{ background: 'var(--green)' }} />fazla / paylaşım</span>
        <span><i style={{ background: 'var(--amber)' }} />açık · güneş</span>
        <span><i style={{ background: 'var(--blue)' }} />34,5 kV fider</span>
        <span><i style={{ background: 'var(--violet)' }} />rüzgâr</span>
        <span><i style={{ background: '#ff8a5b' }} />doğalgaz</span>
        {big && <span>noktalar akış yönünde hareket eder · hız ∝ kW</span>}
      </div>
      <div className="maphint">sürükle: döndür · sağ tık: kaydır · tekerlek: imlece yakınlaş · çift tık: odaklan · tıkla: seç</div>
    </div>
  )
}

function LedgerStrip({ snap }: { snap: Snapshot }) {
  const b = snap.ledger.last[0]
  const txs = b ? b.txs.slice(0, 2) : []
  const plan = snap.events.find((e) => e.kind === 'PLAN' || e.kind === 'BAŞLADI')
  return (
    <div className="ledger">
      <div className="h"><span>Kayıt defteri · son tahsisler</span><span>hash zinciri · blok #{snap.ledger.height}</span></div>
      {txs.map((t) => (
        <div key={t.id}>
          {b.time.split(' ').pop()} <span className="ok">TAHSİS #{t.id}</span> {t.from} → {t.to} · {kwh(t.kwh_delivered, 2)} · η {n(t.eta, 2)} · blok {b.height} · <span className="vi">{short(b.hash)}</span>
          {b.consensus && ` · komite onayı ${b.consensus.k - b.consensus.malicious_in_committee}/${b.consensus.k}`}
        </div>
      ))}
      {txs.length === 0 && <div>{b ? `${b.time} · blok #${b.height} boş (bu 15 dakikada paylaşım olmadı)` : 'henüz blok yok'}</div>}
      {plan && <div>{plan.time} <span className="am">{plan.kind}</span> {plan.text}</div>}
    </div>
  )
}

function Selected({ snap, pick, setPhoneHome, buildings }: { snap: Snapshot; pick: Pick; setPhoneHome: (id: string) => void; buildings: Building[] }) {
  const T = snap.totals
  const D = T.day
  const c = snap.city
  const head = (tag: string, title: string) => (
    <>
      <div className="h"><span>Seçili varlık</span><span className="tag" style={{ fontSize: 9.5 }}>{tag}</span></div>
      <h3>{title}</h3>
    </>
  )
  if (pick.type === 'district') {
    const d = c.districts.find((x) => x.id === pick.id)
    if (!d) return null
    const list = buildings.map((b, i) => ({ b, s: c.buildings[i] })).filter((x) => x.b.district === d.id).sort((a, b) => (b.s?.[0] ?? 0) - (a.s?.[0] ?? 0))
    return (
      <div className="card">
        {head('34,5 kV fider', d.name)}
        <dl className="rows">
          <dt>Bina / daire</dt><dd>{d.buildings} / {d.flats || '—'}</dd>
          <dt>Anlık talep</dt><dd className="am">{mw(d.load_kw)}</dd>
          <dt>Çatı GES</dt><dd>{d.pv_kw > 1 ? mw(d.pv_kw) : '—'}</dd>
          <dt>Durum</dt><dd className={d.shed > 0.001 ? 'rd' : 'ok'}>{d.shed > 0.001 ? `yük atıldı %${n(d.shed * 100, 0)}` : 'besleniyor'}</dd>
        </dl>
        <div className="note" style={{ margin: '10px 0 4px' }}>En çok tüketen binalar</div>
        {list.slice(0, 5).map(({ b, s }) => (
          <div key={b.id} className="prow-d"><span>{b.id} · {b.kind === 'apartment' ? `${b.floors} katlı apartman` : b.name}</span><em>{mw(s?.[0] ?? 0)}</em></div>
        ))}
        <div className="note" style={{ marginTop: 8 }}>Ada modunda arz yetmezse fiderler şu sırayla yük atar: OSB → plazalar → AVM → mahalleler.</div>
      </div>
    )
  }
  if (pick.type === 'building') {
    const i = buildings.findIndex((b) => b.id === pick.id)
    const b = buildings[i]
    if (!b) return null
    const [load, pv, running, shed] = c.buildings[i] ?? [0, 0, 1, 0]
    const kind: Record<string, string> = { apartment: b.sub === 'toki' ? 'Toplu konut' : 'Apartman', tower: 'Ofis kulesi', mall: 'AVM', school: 'Okul', mosque: 'Cami', factory: 'Fabrika' }
    const dname = c.districts.find((d) => d.id === b.district)?.name ?? b.district
    return (
      <div className="card">
        {head(b.id, b.kind === 'apartment' || b.kind === 'tower' ? `${kind[b.kind]} · ${b.floors} kat` : b.name)}
        <dl className="rows">
          <dt>Tür</dt><dd>{kind[b.kind]}</dd>
          <dt>Bölge</dt><dd>{dname}</dd>
          {b.flats > 0 && (<><dt>Daire</dt><dd>{b.flats}</dd></>)}
          <dt>Anlık tüketim</dt><dd className="am">{mw(load)}</dd>
          <dt>Tepe talep (profil)</dt><dd>{b.peak_kw ? mw(b.peak_kw) : b.flats ? `~${n(b.flats * 0.72 * 1.2, 0)} kW` : '—'}</dd>
          <dt>Çatı GES</dt><dd>{b.pv_kwp > 0 ? `${n(b.pv_kwp, 0)} kWp · ${kw(pv)}` : b.roof === 'flat' && b.kind === 'apartment' ? 'yok · güneşli su ısıtıcısı' : 'yok'}</dd>
          {b.kind === 'mall' && (<><dt>Şarj istasyonu</dt><dd className="ok">{kw(c.ev_hub_kw, 0)} · 6 × 22 kW</dd></>)}
          <dt>Durum</dt><dd className={shed > 0.001 || !running ? 'rd' : 'ok'}>{!running ? (b.kind === 'factory' ? 'üretim durdu' : 'enerji kesik') : shed > 0.001 ? `yük atıldı %${n(shed * 100, 0)}` : 'besleniyor'}</dd>
        </dl>
        <div className="ctlrow">
          <button className={`btn ${running ? '' : 'on'}`} onClick={() => cityCtl({ building: b.id, running: !running })}>{b.kind === 'factory' ? (running ? 'Üretimi durdur' : 'Üretimi başlat') : running ? 'Enerjiyi kes (test)' : 'Enerjiyi ver'}</button>
          {b.kind === 'factory' && <button className={`btn ${c.ctl.demand_response ? 'on' : ''}`} onClick={() => cityCtl({ demand_response: !c.ctl.demand_response })}>Talep yönetimi {c.ctl.demand_response ? 'açık' : 'kapalı'}</button>}
          {b.kind === 'mall' && <button className={`btn ${c.ctl.smart_ev ? 'on' : ''}`} onClick={() => cityCtl({ smart_ev: !c.ctl.smart_ev })}>Akıllı şarj {c.ctl.smart_ev ? 'açık' : 'kapalı'}</button>}
        </div>
        <div className="note" style={{ marginTop: 8 }}>Şehir binaları toplu yük profiliyle simüle edilir (konut akşam, ofis gündüz, fabrika vardiya). Çamlık evleri tek tek simüle edilir.</div>
      </div>
    )
  }
  if (pick.type === 'asset' && pick.id === 'DGKÇS-1')
    return (
      <div className="card">
        {head('DGKÇS-1', 'Doğalgaz kombine çevrim santrali')}
        <dl className="rows"><dt>Kurulu güç</dt><dd>{mw(c.plant_rated_kw, 0)}</dd><dt>Anlık üretim</dt><dd style={{ color: '#ff9b6b' }}>{mw(c.plant_kw)}</dd></dl>
        <div className="meter"><i style={{ width: `${(c.plant_kw / c.plant_rated_kw) * 100}%`, background: '#ff8a5b' }} /></div>
        <dl className="rows">
          <dt>CO₂ (anlık)</dt><dd>{n((c.plant_kw * c.ef_gas) / 1000, 2)} t/sa</dd>
          <dt>Bugün üretim</dt><dd>{n(c.day.plant_kwh / 1000, 1)} MWh</dd>
          <dt>Emisyon katsayısı</dt><dd>{n(c.ef_gas * 1000, 0)} g/kWh · IPCC AR5</dd>
          <dt>Görev</dt><dd>yenilenebilir yetmeyince</dd>
        </dl>
        <div className="ctlrow">
          <button className={`btn ${c.ctl.plant_enabled ? '' : 'on'}`} onClick={() => cityCtl({ plant_enabled: !c.ctl.plant_enabled })}>{c.ctl.plant_enabled ? 'Arıza: devreden çıkar' : 'Devreye al'}</button>
        </div>
        <label className="field" style={{ marginTop: 8 }}>Üst sınır: {n(c.ctl.plant_max_kw / 1000, 0)} MW
          <input type="range" min={0} max={c.plant_rated_kw} step={1000} value={c.ctl.plant_max_kw} onChange={(e) => cityCtl({ plant_max_kw: +e.target.value })} />
        </label>
        <div className="note" style={{ marginTop: 8 }}>Katsayı kaynaklıdır: doğrudan (baca) salımı, IPCC AR5 medyanı (aralık 350–490), IPCC 2006 yakıt verisiyle çapraz kontrol edildi. Yaşam döngüsü dahil değil; kaynakça Araştırma özeti sayfasında. Santral, güneş ve rüzgârın karşılamadığı açığı kapatır; daha fazla paylaşım = daha az doğalgaz.</div>
      </div>
    )
  if (pick.type === 'asset' && pick.id === 'TM-1')
    return (
      <div className="card">
        {head('TM-1', 'Trafo merkezi · 154/34,5 kV')}
        <dl className="rows"><dt>Kapasite</dt><dd>{c.tm_rated_mva} MVA</dd><dt>Anlık yük</dt><dd>{n(c.tm_mva, 2)} MVA</dd></dl>
        <div className="meter"><i style={{ width: `${Math.min(100, (c.tm_mva / c.tm_rated_mva) * 100)}%`, background: 'var(--blue)' }} /></div>
        <dl className="rows">
          <dt>Ulusal şebeke</dt><dd className="bl">{c.import_kw > 1 ? `alım ${mw(c.import_kw)}` : c.export_kw > 1 ? `veriş ${mw(c.export_kw)}` : 'dengede'}</dd>
          <dt>Bugün alınan / verilen</dt><dd>{n(c.day.import_kwh / 1000, 1)} / {n(c.day.export_kwh / 1000, 1)} MWh</dd>
          <dt>Çamlık (TR-1)</dt><dd>{c.camlik_kw > 0 ? 'alım' : 'veriş'} {kw(Math.abs(c.camlik_kw), 0)}</dd>
          <dt>Sokak aydınlatması</dt><dd>{kw(c.street_kw, 0)}</dd>
        </dl>
        <div className="ctlrow">
          <button className={`btn ${c.ctl.grid_connected ? '' : 'on'}`} onClick={() => cityCtl({ grid_connected: !c.ctl.grid_connected })}>{c.ctl.grid_connected ? 'Ulusal şebekeyi kes (ada modu)' : 'Şebekeye yeniden bağlan'}</button>
        </div>
      </div>
    )
  if (pick.type === 'asset' && pick.id === 'GES-2')
    return (
      <div className="card">
        {head('GES-2', 'Şehir güneş tarlası')}
        <dl className="rows">
          <dt>Kurulu güç</dt><dd>{n(c.ges2_kwp / 1000, 0)} MWp</dd>
          <dt>Anlık üretim</dt><dd className="am">{mw(c.ges2_kw)}</dd>
          <dt>Kapasite oranı</dt><dd>{pct((c.ges2_kw / c.ges2_kwp) * 100)}</dd>
          <dt>Bugün</dt><dd>{n(c.day.ges2_kwh / 1000, 1)} MWh</dd>
          <dt>Konum</dt><dd>şehir dışı · batı</dd>
        </dl>
        <div className="ctlrow"><button className={`btn ${c.ctl.ges2_enabled ? '' : 'on'}`} onClick={() => cityCtl({ ges2_enabled: !c.ctl.ges2_enabled })}>{c.ctl.ges2_enabled ? 'Arıza: devreden çıkar' : 'Devreye al'}</button></div>
      </div>
    )
  if (pick.type === 'asset' && pick.id === 'RES-2')
    return (
      <div className="card">
        {head('RES-2', 'Rüzgâr çiftliği')}
        <dl className="rows">
          <dt>Türbin</dt><dd>{c.res2_units} × {n(c.res2_unit_kw / 1000, 1)} MW</dd>
          <dt>Rüzgâr hızı</dt><dd>{n(snap.weather.wind_ms)} m/s</dd>
          <dt>Anlık üretim</dt><dd className="vi">{mw(c.res2_kw)}</dd>
          <dt>Bugün</dt><dd>{n(c.day.res2_kwh / 1000, 1)} MWh</dd>
        </dl>
        <div className="ctlrow"><button className={`btn ${c.ctl.res2_enabled ? '' : 'on'}`} onClick={() => cityCtl({ res2_enabled: !c.ctl.res2_enabled })}>{c.ctl.res2_enabled ? 'Bakıma al' : 'Bakımı bitir'}</button></div>
      </div>
    )
  if (pick.type === 'home') {
    const h = snap.homes.find((x) => x.spec.id === pick.id)!
    const s = h.st
    return (
      <div className="card">
        <div className="h"><span>Seçili ev</span><span className="tag" style={{ fontSize: 9.5 }}>{h.spec.id}</span></div>
        <h3>Ev {h.spec.id.slice(1)} · fider {h.spec.feeder}</h3>
        <dl className="rows">
          <dt>Çatı GES</dt><dd>{h.spec.pv_kwp > 0 ? `${n(h.spec.pv_kwp, 1)} kWp · ${kw(s.pv_kw)}` : 'yok'}</dd>
          <dt>Tüketim</dt><dd>{kw(s.load_kw)}</dd>
          <dt>Net (dışarıya)</dt><dd className={s.residual_kw >= 0 ? 'ok' : 'am'}>{kw(s.residual_kw)}</dd>
          <dt>Komşuya / komşudan</dt><dd>{n(s.shared_out_kw, 2)} / {n(s.shared_in_kw, 2)} kW</dd>
          <dt>Ev bataryası</dt><dd>{h.spec.battery_kwh > 0 ? `%${n((s.soc_kwh / h.spec.battery_kwh) * 100, 0)} · ${kw(s.bat_kw)}` : 'yok'}</dd>
          <dt>Araç</dt><dd>{h.spec.ev ? (s.ev_home ? `%${n((s.ev_soc_kwh / h.spec.ev.capacity_kwh) * 100, 0)} · ${kw(s.ev_kw)}` : 'yolda') : 'yok'}</dd>
          <dt>Bugün üretim / tüketim</dt><dd>{n(s.today.pv_kwh)} / {n(s.today.load_kwh)} kWh</dd>
        </dl>
        <div style={{ marginTop: 10 }}><button className="btn" onClick={() => setPhoneHome(h.spec.id)}>Telefonda aç</button></div>
      </div>
    )
  }
  const id = pick.id
  if (id === 'TR-1')
    return (
      <div className="card">
        <div className="h"><span>Seçili varlık</span><span className="tag" style={{ fontSize: 9.5 }}>TR-1</span></div>
        <h3>Dağıtım trafosu</h3>
        <dl className="rows"><dt>Güç / gerilim</dt><dd>{T.tr_rated_kva} kVA · 34,5/0,4 kV</dd><dt>Anlık yük</dt><dd>{n(T.tr_kva)} kVA</dd></dl>
        <div className="meter"><i style={{ width: `${Math.min(100, T.tr_load_pct)}%`, background: T.tr_load_pct > 80 ? 'var(--red)' : 'var(--blue)' }} /></div>
        <dl className="rows">
          <dt>Yük oranı</dt><dd>{pct(T.tr_load_pct)}</dd>
          <dt>Akış yönü</dt><dd className="bl">{T.tr_kw < -0.05 ? 'şebekeye ihracat' : T.tr_kw > 0.05 ? 'şebekeden alım' : 'dengede'}</dd>
          <dt>Yağ sıcaklığı (tahmini)</dt><dd>{n(T.tr_oil_c, 0)} °C</dd>
          <dt>Anlık kayıp</dt><dd>{kw(T.tr_loss_kw, 2)}</dd>
          <dt>Fider A (E01–E10)</dt><dd>{kw(T.feeder_a_kw)}</dd>
          <dt>Fider B (E11–E20)</dt><dd>{kw(T.feeder_b_kw)}</dd>
        </dl>
      </div>
    )
  if (id === 'GES-1')
    return (
      <div className="card">
        <div className="h"><span>Seçili varlık</span><span className="tag" style={{ fontSize: 9.5 }}>GES-1</span></div>
        <h3>Topluluk güneş tarlası</h3>
        <dl className="rows">
          <dt>Kurulu güç</dt><dd>{T.ges_kwp} kWp · 138× 435 W</dd>
          <dt>Anlık üretim</dt><dd className="am">{kw(T.ges_kw)}</dd>
          <dt>Kapasite oranı</dt><dd>{pct((T.ges_kw / T.ges_kwp) * 100)}</dd>
          <dt>Panel düzlemi ışınımı</dt><dd>{n(snap.weather.poa, 0)} W/m²</dd>
          <dt>Güneş yüksekliği</dt><dd>{n(snap.weather.sun_elev, 1)}°</dd>
          <dt>Bugün</dt><dd>{kwh(D.ges_kwh)}</dd>
        </dl>
      </div>
    )
  if (id === 'RES-1')
    return (
      <div className="card">
        <div className="h"><span>Seçili varlık</span><span className="tag" style={{ fontSize: 9.5 }}>RES-1</span></div>
        <h3>Küçük rüzgâr türbini</h3>
        <dl className="rows">
          <dt>Nominal güç</dt><dd>{T.res_rated_kw} kW</dd>
          <dt>Rüzgâr hızı</dt><dd>{n(snap.weather.wind_ms)} m/s</dd>
          <dt>Anlık üretim</dt><dd className="vi">{kw(T.res_kw)}</dd>
          <dt>Durum</dt><dd>{T.res_kw > 0.05 ? 'devrede' : 'rüzgâr devreye girme hızının altında'}</dd>
          <dt>Güç eğrisi</dt><dd>3 / 11,5 / 25 m/s</dd>
          <dt>Bugün</dt><dd>{kwh(D.res_kwh)}</dd>
        </dl>
      </div>
    )
  if (id === 'BAT')
    return (
      <div className="card">
        <div className="h"><span>Seçili varlık</span><span className="tag" style={{ fontSize: 9.5 }}>BAT</span></div>
        <h3>Topluluk bataryası</h3>
        <dl className="rows"><dt>Kapasite</dt><dd>{T.cbat_cap} kWh LFP · 100 kW</dd><dt>Doluluk</dt><dd>{pct(T.cbat_pct)} · {n(T.cbat_kwh, 0)} kWh</dd></dl>
        <div className="meter"><i style={{ width: `${T.cbat_pct}%`, background: 'var(--green)' }} /></div>
        <dl className="rows"><dt>Anlık</dt><dd className="ok">{T.cbat_kw > 0.1 ? `şarj ${kw(T.cbat_kw)}` : T.cbat_kw < -0.1 ? `deşarj ${kw(-T.cbat_kw)}` : 'beklemede'}</dd><dt>Verim (tek yön)</dt><dd>%95</dd><dt>Alt sınır</dt><dd>%10</dd></dl>
      </div>
    )
  return (
    <div className="card">
      <div className="h"><span>Seçili varlık</span><span className="tag" style={{ fontSize: 9.5 }}>OG</span></div>
      <h3>Dağıtım şebekesi bağlantısı</h3>
      <dl className="rows">
        <dt>Anlık</dt><dd className="bl">{T.tr_kw >= 0 ? `alınan ${kw(T.tr_kw)}` : `verilen ${kw(-T.tr_kw)}`}</dd>
        <dt>Bugün alınan</dt><dd>{kwh(D.import_kwh)}</dd>
        <dt>Bugün verilen</dt><dd>{kwh(D.export_kwh)}</dd>
        <dt>Kayıplar (bugün)</dt><dd>{kwh(D.loss_kwh)}</dd>
      </dl>
    </div>
  )
}

function ConsensusCard({ snap, go }: { snap: Snapshot; go: (v: ViewId) => void }) {
  const c = snap.consensus
  const r = c.last
  return (
    <div className="card">
      <div className="h"><span>Konsensüs · canlı</span><span className={r?.finalized ? 'ok' : 'am'} style={{ fontSize: 11 }}>● {r?.finalized ? 'sağlıklı' : 'bekleniyor'}</span></div>
      <div className="mini" style={{ marginTop: 9 }}>
        <div>Son blok<b>#{snap.ledger.height}</b></div>
        <div>Komite<b>{c.k} / {c.n}</b></div>
        <div>Finalite (simüle ağ)<b>{r?.latency_ms ? `${n(r.latency_ms, 0)} ms` : '—'}</b></div>
        <div>Mesaj / blok<b>{r ? n(r.messages, 0) : '—'}</b></div>
      </div>
      <div className="note" style={{ marginTop: 8 }}>
        Komite boyutu güvenlik hedefinden hesaplanır (risk {c.p_fail === 0 ? '0' : c.p_fail.toExponential(1)}); enerji yalnızca lider görevini belirler.{' '}
        <button className="ok" onClick={() => go('consensus')}>Ayrıntı ›</button>
      </div>
    </div>
  )
}

function ReportsCard({ homeId }: { homeId: string }) {
  const open = (k: string) => openReport(`/api/report/${k}.pdf`)
  return (
    <div className="card">
      <div className="h"><span>Anlık raporlar</span></div>
      <div style={{ margin: '9px 0 6px' }}><button className="btn primary" style={{ display: 'block', width: '100%', padding: 8 }} onClick={() => open('gunluk')}>PDF rapor oluştur</button></div>
      <button className="rep" onClick={() => open('gunluk')}><span>Günlük şebeke özeti</span><span>PDF</span></button>
      <button className="rep" onClick={() => open('konsensus')}><span>Konsensüs deney raporu</span><span>PDF</span></button>
      <button className="rep" onClick={() => open(`ev-${homeId}`)}><span>Ev {homeId.slice(1)} enerji raporu</span><span>PDF</span></button>
    </div>
  )
}

export type WinState = 'normal' | 'max' | 'min'

function AlarmBar({ snap }: { snap: Snapshot }) {
  const c = snap.city
  if (c.unserved_kw <= 1 && c.ctl.grid_connected && c.ctl.plant_enabled && c.ctl.ges2_enabled && c.ctl.res2_enabled) return null
  const shed = c.districts.filter((d) => d.shed > 0.001)
  const off = [!c.ctl.grid_connected && 'ulusal şebeke bağlantısı yok (ada modu)', !c.ctl.plant_enabled && 'DGKÇS-1 devre dışı', !c.ctl.ges2_enabled && 'GES-2 devre dışı', !c.ctl.res2_enabled && 'RES-2 bakımda'].filter(Boolean)
  return (
    <div className={`alarm ${c.unserved_kw > 1 ? 'bad' : ''}`}>
      <b>{c.unserved_kw > 1 ? `⚠ ${n(c.unserved_kw / 1000, 2)} MW talep karşılanamıyor` : '● Olağan dışı işletme'}</b>
      <span>{off.join(' · ')}{shed.length ? ` · yük atılan: ${shed.map((d) => `${d.name} %${n(d.shed * 100, 0)}`).join(', ')}` : ''}{c.curtailed_kw > 1 ? ` · ${mw(c.curtailed_kw)} yenilenebilir kısıldı` : ''}</span>
    </div>
  )
}

export function Console({ snap, conn, homeId, setHomeId, win, setWin }: { snap: Snapshot; conn: Conn; homeId: string; setHomeId: (id: string) => void; win: WinState; setWin: (w: WinState) => void }) {
  const [view, setView] = useState<ViewId>('overview')
  const [buildings, setBuildings] = useState<Building[]>([])
  useEffect(() => {
    apiFetch('/api/city').then((r) => r.json()).then((d) => setBuildings(d.buildings)).catch(() => {})
  }, [])
  const [pick, setPick] = useState<Pick>({ type: 'asset', id: 'DGKÇS-1' })
  const onPick = (p: Pick) => {
    setPick(p)
    if (p.type === 'home') setHomeId(p.id)
  }
  const selectHome = (id: string) => onPick({ type: 'home', id })
  const withRight = ['overview', 'map', 'plants', 'lines', 'sharing', 'homes'].includes(view)
  const counts: Partial<Record<ViewId, string>> = { homes: String(20 + buildings.length), plants: '6', lines: '2', sharing: String(snap.totals.active_allocs) }
  const t = snap.time
  // the guided tour: which step is on screen, and where it sends the city camera
  const [tour, setTour] = useState<number | null>(null)
  const [tourHome, setTourHome] = useState('E07')
  const [glide, setGlide] = useState<Glide | undefined>()
  const snapRef = useRef(snap)
  useEffect(() => {
    snapRef.current = snap
  })
  const tourGo = useCallback(
    (i: number) => {
      const st = STEPS[i]
      const id = st.pickHome ? sunniestHome(snapRef.current) : tourHome
      if (st.pickHome) {
        setTourHome(id)
        setPick({ type: 'home', id })
        setHomeId(id)
      }
      if (st.camera) setGlide({ key: Date.now(), ...st.camera(id) })
      setView(st.view)
      setTour(i)
    },
    [tourHome, setHomeId],
  )
  const tourEnd = useCallback(() => setTour(null), [])
  const top = (v: ViewId) => <TopBar snap={snap} title={TITLES[v]} go={setView} tour={tour === null ? () => tourGo(0) : undefined} />
  return (
    <div className="mac">
      <div className="mac-bar" onDoubleClick={() => setWin(win === 'max' ? 'normal' : 'max')}>
        <div className="lights">
          <button className="l-red" title="Küçült" aria-label="Pencereyi kapat" onClick={() => setWin('min')} />
          <button className="l-yel" title="Simge durumuna küçült" aria-label="Simge durumuna küçült" onClick={() => setWin('min')} />
          <button className="l-grn" title={win === 'max' ? 'Normal boyut' : 'Tam ekran'} aria-label="Tam ekran" onClick={() => setWin(win === 'max' ? 'normal' : 'max')} />
        </div>
        <div className="mac-title">GreenConsensus — Şebeke operatör konsolu</div>
        <div className="mac-right"><span className={`dot ${conn === 'live' ? '' : 'down'}`} />{t.date} · {t.clock}</div>
      </div>
      <div className={`lscreen ${withRight ? '' : 'wide'}`}>
        <aside className="side">
          <div className="logo">
            <svg width="26" height="26" viewBox="0 0 26 26"><rect width="26" height="26" rx="7" fill="#11231c" /><path d="M7 17c0-6 5-10 12-10-1 7-5 12-11 12" fill="none" stroke="#3ddc97" strokeWidth="1.8" /><circle cx="8" cy="18" r="2" fill="#3ddc97" /></svg>
            <div>GreenConsensus<small>Şebeke operatör konsolu</small></div>
          </div>
          <nav className="nav">
            {NAV.map((it) =>
              typeof it === 'string' ? (
                <div key={it} className="sec">{it}</div>
              ) : (
                <button key={it[0]} className={view === it[0] ? 'on' : ''} onClick={() => setView(it[0])}>
                  <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round"><path d={ICON[it[0]]} /></svg>
                  {it[1]}
                  {counts[it[0]] && <span className="n">{counts[it[0]]}</span>}
                </button>
              ),
            )}
          </nav>
          <div className="engine">
            <span className={`dot ${conn === 'live' ? '' : 'down'}`} />
            <b>Rust motoru</b> {conn === 'live' ? (LOCAL ? 'bu tarayıcıda çalışıyor' : 'çalışıyor') : 'bağlantı yok'}
            <br />tick 250 ms · hız {t.paused ? 'durdu' : `${t.speed}×`}
            <br />{buildings.length} bina + 20 ev · 6 tesis
            <br />{snap.consensus.n} doğrulayıcı
            <br />{LOCAL ? 'WebAssembly · yalnız bu sayfaya ait' : 'oturum: yalnız bu cihaza ait'}
          </div>
        </aside>

        {(view === 'overview' || view === 'map') && (
          <main className="main">
            {top(view)}
            <AlarmBar snap={snap} />
            {view === 'overview' && <Kpis snap={snap} />}
            {view === 'map' && <div className="note m-only">Şemayı sağa-sola kaydırarak gezin. Bir kutuya dokununca ayrıntısı açılır; kesicilere dokununca hat açılıp kapanır.</div>}
            {view === 'overview' ? <MapPanel snap={snap} selected={pick} onPick={onPick} conn={conn} glide={glide} /> : <div className="map sldwrap"><GridDiagram snap={snap} pick={pick} onPick={onPick} /></div>}
            {view === 'overview' && <LedgerStrip snap={snap} />}
          </main>
        )}
        {view === 'homes' && <HomesView snap={snap} homeId={homeId} onSelect={selectHome} buildings={buildings} onPick={onPick} pick={pick} top={top('homes')} />}
        {view === 'plants' && <PlantsView snap={snap} onPick={onPick} top={top('plants')} />}
        {view === 'lines' && <LinesView snap={snap} onSelect={selectHome} onPick={onPick} top={top('lines')} />}
        {view === 'sharing' && <SharingView snap={snap} onSelect={selectHome} top={top('sharing')} />}
        {view === 'project' && <ProjectView top={top('project')} go={setView} />}
        {view === 'consensus' && <ConsensusView snap={snap} top={top('consensus')} />}
        {view === 'ledger' && <LedgerView snap={snap} top={top('ledger')} />}
        {view === 'scenarios' && <ScenariosView snap={snap} top={top('scenarios')} />}
        {view === 'reports' && <ReportsView snap={snap} homeId={homeId} top={top('reports')} />}
        {view === 'settings' && <SettingsView snap={snap} top={top('settings')} />}

        {withRight && (
          <aside className="right">
            <Selected snap={snap} pick={pick} setPhoneHome={setHomeId} buildings={buildings} />
            <ConsensusCard snap={snap} go={setView} />
            <ReportsCard homeId={homeId} />
          </aside>
        )}
      </div>
      {tour !== null && <JuryTour key={tour} step={tour} snap={snap} homeId={tourHome} buildings={buildings.length} go={tourGo} close={tourEnd} />}
    </div>
  )
}
