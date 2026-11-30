// Left screen: the homeowner's app for one home (default E07). Every control here changes the Rust simulation.
import { useState } from 'react'
import { api, useHomeHistory } from '../api'
import { clock, kw, kwh, n, pct } from '../format'
import { House3D } from '../three/View3D'
import { LineChart } from '../ui/LineChart'
import type { Device, Home, Snapshot } from '../types'
import { openReport } from '../session'

type Tab = 'home' | 'devices' | 'share' | 'account'

const INK = '#17181a'
const SUN = '#b97a0e'
const GREEN = '#1f9d61'
const BLUE = '#2f7fd8'
const AMBER = '#e2a23a'
const GRAY = '#b9b4aa'
const quiet = (p: Promise<unknown>) => p.catch(() => {})

function sky(cloud: number, elev: number) {
  if (elev < -1) return 'Gece'
  if (cloud < 0.2) return 'Açık'
  if (cloud < 0.55) return 'Parçalı bulutlu'
  return 'Kapalı'
}

function SunIcon({ night }: { night: boolean }) {
  return night ? (
    <svg width="14" height="14" viewBox="0 0 14 14"><path d="M9.5 1.5a5.5 5.5 0 1 0 3 9.6A6 6 0 0 1 9.5 1.5z" fill="#6b7a99" /></svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 14 14">
      <circle cx="7" cy="7" r="3.2" fill="#f2a516" />
      <g stroke="#f2a516" strokeWidth="1.4" strokeLinecap="round"><path d="M7 .8v1.6M7 11.6v1.6M.8 7h1.6M11.6 7h1.6M2.6 2.6l1.1 1.1M10.3 10.3l1.1 1.1M2.6 11.4l1.1-1.1M10.3 3.7l1.1-1.1" /></g>
    </svg>
  )
}

const ICONS: Record<string, { bg: string; fg: string; path: React.ReactNode }> = {
  heating: { bg: '#e9f6ef', fg: GREEN, path: <><rect x="2" y="3" width="14" height="12" rx="2" /><path d="M6 9h6M9 6v6" /></> },
  washer: { bg: '#fdf3e0', fg: '#c47f00', path: <><circle cx="9" cy="10" r="4.5" /><rect x="3" y="2" width="12" height="15" rx="2" /></> },
  dishwasher: { bg: '#eef0fb', fg: '#5b63c7', path: <><rect x="3" y="2" width="12" height="15" rx="2" /><path d="M3 6h12M7 10h4" /></> },
  oven: { bg: '#fcebe8', fg: '#c4523a', path: <><rect x="2" y="3" width="14" height="13" rx="2" /><rect x="5" y="8" width="8" height="5" rx="1" /><path d="M5 5.5h1M8 5.5h1" /></> },
  boiler: { bg: '#fdeee6', fg: '#d0612e', path: <><rect x="5" y="2" width="8" height="14" rx="4" /><path d="M9 6v5M7 16v1.5M11 16v1.5" /></> },
  ev: { bg: '#e8f1fc', fg: BLUE, path: <><path d="M3 12l1.5-4.5A2 2 0 0 1 6.4 6h5.2a2 2 0 0 1 1.9 1.5L15 12v3H3z" /><circle cx="6" cy="13" r="1" /><circle cx="12" cy="13" r="1" /></> },
}

function Ico({ k }: { k: string }) {
  const i = ICONS[k]
  return (
    <div className="ico" style={{ background: i.bg }}>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke={i.fg} strokeWidth="1.8">{i.path}</svg>
    </div>
  )
}

function devStatus(d: Device, home: Home) {
  const s = d.state
  if (d.kind === 'heating') return s.state === 'off' ? 'kapalı' : `içeride ${n(home.st.indoor_c, 0)}°C · ${d.kw > 0.05 ? 'ısıtıyor' : 'hedefte'}`
  if (d.kind === 'oven') return s.state === 'off' ? 'kapalı' : 'açık'
  if (s.state === 'waiting') return `güneşi bekliyor · en geç ${clock(s.deadline_h)}`
  if (s.state === 'running') return `çalışıyor · ${Math.ceil(s.remaining_min)} dk kaldı`
  return 'kapalı · açınca güneş saatine planlanır'
}

function DeviceRow({ d, home }: { d: Device; home: Home }) {
  const s = d.state.state
  const cls = s === 'off' ? '' : s === 'waiting' ? 'wait' : 'on'
  return (
    <div className="dev">
      <Ico k={d.kind} />
      <div className="t">
        <b>{d.name}</b>
        <small>{devStatus(d, home)}</small>
      </div>
      {s === 'waiting' ? <span className="kw" style={{ color: '#c47f00' }}>planlı</span> : d.kw > 0.01 && <span className="kw">{kw(d.kw)}</span>}
      <button className={`tog ${cls}`} aria-label={`${d.name} aç/kapat`} onClick={() => quiet(api.device(home.spec.id, d.id, 'toggle'))} />
    </div>
  )
}

function evState(home: Home, h: number) {
  const st = home.st
  const ev = home.spec.ev!
  const soc = (st.ev_soc_kwh / ev.capacity_kwh) * 100
  const cur = st.ev_trips.find((t) => t.started && !t.done)
  const left = st.ev_target * ev.capacity_kwh - st.ev_soc_kwh
  const hrs = st.ev_kw > 0.05 ? left / (st.ev_kw * 0.92) : Infinity
  let line: string
  if (!st.ev_home && cur) line = `yolda (${cur.kind}) · %${n(soc, 0)} · dönüş ~${clock(cur.return_h)}`
  else if (st.ev_kw > 0.05) line = `şarj oluyor · %${n(soc, 0)} → %${n(st.ev_target * 100, 0)}${hrs < 12 ? ` · ~${clock(h + hrs)}` : ''}`
  else if (left <= 0.05) line = `evde · %${n(soc, 0)} · hedefte`
  else line = `evde · %${n(soc, 0)} · ${st.ev_mode === 'night' ? 'gece 00:00–06:00 şarj olacak' : st.ev_mode === 'solar' ? 'güneş fazlasını bekliyor' : st.ev_mode === 'off' ? 'şarj kapalı' : 'bekliyor'}`
  return { soc, line }
}

function EvRow({ home, h }: { home: Home; h: number }) {
  const ev = home.spec.ev!
  const st = home.st
  const e = evState(home, h)
  return (
    <div className="dev">
      <Ico k="ev" />
      <div className="t">
        <b>{ev.model.replace(' Standart Menzil', '').replace(' Uzun Menzil', ' Uzun')} · {n(ev.capacity_kwh, 1)} kWh</b>
        <small>{e.line}</small>
        <div className="prog"><i style={{ width: `${Math.min(100, e.soc)}%`, background: !st.ev_home ? '#8d96a3' : undefined }} /></div>
      </div>
      {st.ev_kw > 0.05 && <span className="kw">{kw(st.ev_kw)}</span>}
    </div>
  )
}

function FlowCard({ home }: { home: Home }) {
  const st = home.st
  const pv = st.pv_kw
  const parts =
    pv > 0.05
      ? [
          { name: 'Ev', v: st.solar.house, c: INK },
          { name: 'Batarya', v: st.solar.battery, c: GREEN },
          { name: 'Araç', v: st.solar.ev, c: BLUE },
          { name: `Komşuya${st.solar.top_neighbor ? ` (${st.solar.top_neighbor})` : ''}`, v: st.solar.neighbors, c: AMBER },
          { name: 'Şebeke', v: st.solar.grid, c: GRAY },
        ]
      : [
          { name: 'Güneş', v: Math.max(0, pv), c: SUN },
          { name: 'Ev bataryası', v: Math.max(0, -st.bat_kw), c: GREEN },
          { name: 'Komşular', v: st.shared_in_kw, c: BLUE },
          { name: 'Şebeke', v: Math.max(0, st.grid_kw), c: GRAY },
        ]
  return (
    <div className="pcard">
      <h4>{pv > 0.05 ? 'Güneş enerjisi şu an nereye gidiyor' : 'Evin enerjisi şu an nereden geliyor'}</h4>
      <div className="bar">{parts.map((p) => <i key={p.name} style={{ flexGrow: Math.max(p.v, 0), background: p.c }} />)}</div>
      <div className="legend">
        {parts.map((p) => (
          <span key={p.name}><i style={{ background: p.c }} />{p.name}<em>{kw(p.v)}</em></span>
        ))}
      </div>
    </div>
  )
}

function Stepper({ value, unit, onMinus, onPlus }: { value: string; unit?: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <span className="stepper">
      <button onClick={onMinus} aria-label="azalt">−</button>
      <b>{value}{unit}</b>
      <button onClick={onPlus} aria-label="artır">+</button>
    </span>
  )
}

function DayChart({ id }: { id: string }) {
  const { samples } = useHomeHistory(id)
  const day0 = samples.length ? Math.floor(samples[samples.length - 1].t_abs / 86400) * 86400 : 0
  const s = samples.filter((x) => x.t_abs >= day0)
  return (
    <div className="pcard">
      <h4>Bugün · üretim ve tüketim</h4>
      <LineChart light xs={s.map((x) => (x.t_abs - day0) / 3600)} unit="kW" height={112} xFmt={(x) => clock(x)} yMin={0} yFmt={(v) => n(v, 0)}
        series={[{ name: 'Güneş', color: SUN, values: s.map((x) => x.pv_kw) }, { name: 'Tüketim', color: INK, values: s.map((x) => x.load_kw) }]} />
    </div>
  )
}

function Events({ id }: { id: string }) {
  const { events } = useHomeHistory(id)
  return (
    <div className="pcard">
      <h4>Son olaylar</h4>
      {events.length === 0 && <div className="note-p">Henüz olay yok.</div>}
      {events.slice(0, 6).map((e, i) => (
        <div className="prow" key={i}><span style={{ fontWeight: 600 }}>{e.text.replace(`${id} `, '')}</span><em>{e.time}</em></div>
      ))}
    </div>
  )
}

function HomeTab({ home, snap, go }: { home: Home; snap: Snapshot; go: (t: Tab) => void }) {
  const st = home.st
  const sp = home.spec
  const t = st.today
  const self = t.pv_kwh > 0.01 ? pct((t.self_kwh / t.pv_kwh) * 100) : '—'
  const batPct = sp.battery_kwh > 0 ? (st.soc_kwh / sp.battery_kwh) * 100 : 0
  const day = snap.time.h >= 6 && snap.time.h < 23
  const sp0 = day ? st.setpoint_day : st.setpoint_night
  const setT = (d: number) => quiet(day ? api.thermostat(sp.id, st.setpoint_day + d) : api.thermostat(sp.id, undefined, st.setpoint_night + d))
  return (
    <>
      <div className="hero">
        <House3D home={home} weather={snap.weather} />
        <div className="chip" style={{ left: 12, top: 12 }}>
          {sp.pv_kwp > 0 ? <>Güneş · {n(sp.pv_kwp, 1)} kWp<b style={{ color: '#c47f00' }}>{kw(st.pv_kw)}</b></> : <>Çatı GES yok<b style={{ color: '#c47f00' }}>komşudan {kw(st.shared_in_kw)}</b></>}
        </div>
        <div className="chip" style={{ right: 12, top: 12 }}>
          {sp.battery_kwh > 0 ? <>Batarya · {n(sp.battery_kwh, 0)} kWh<b style={{ color: GREEN }}>%{n(batPct, 0)} {st.bat_kw > 0.05 ? '↑' : st.bat_kw < -0.05 ? '↓' : ''}</b></> : <>Tüketim<b>{kw(st.load_kw)}</b></>}
        </div>
        {sp.ev && !st.ev_home && <div className="chip" style={{ right: 12, bottom: 30 }}>Araç<b style={{ color: BLUE }}>yolda</b></div>}
        <div className="hint">sürükle: döndür</div>
      </div>
      <div className="quick">
        <div className="qcard">
          <small>Termostat · {day ? 'gündüz' : 'gece'}</small>
          <Stepper value={n(sp0, 1)} unit="°" onMinus={() => setT(-0.5)} onPlus={() => setT(0.5)} />
          <em>içeride {n(st.indoor_c, 1)}° · {kw(st.heat_kw)}</em>
        </div>
        {sp.ev ? (
          <div className="qcard" onClick={() => go('devices')} style={{ cursor: 'pointer' }}>
            <small>Araç</small>
            <b>{st.ev_home ? (st.ev_kw > 0.05 ? 'Şarjda' : 'Evde') : 'Yolda'}</b>
            <em>%{n((st.ev_soc_kwh / sp.ev.capacity_kwh) * 100, 0)} · {st.ev_home ? kw(st.ev_kw) : `dönüş ~${clock(st.ev_trips.find((x) => !x.done)?.return_h ?? st.ev_return_h)}`}</em>
          </div>
        ) : (
          <div className="qcard"><small>Şebekeden</small><b>{kw(Math.max(0, st.grid_kw))}</b><em>şu an</em></div>
        )}
      </div>
      <FlowCard home={home} />
      <div className="today">
        <div>Bugün üretim<b>{kwh(t.pv_kwh)}</b></div>
        <div>{t.shared_out_kwh >= t.shared_in_kwh ? 'Komşuya verilen' : 'Komşudan alınan'}<b>{kwh(Math.max(t.shared_out_kwh, t.shared_in_kwh))}</b></div>
        <div>Öz tüketim<b>{self}</b></div>
      </div>
      <DayChart id={sp.id} />
      <div className="devs">
        <h4>Cihazlar<span onClick={() => go('devices')}>Tümü ›</span></h4>
        {st.devices.filter((d) => d.kind === 'heating' || d.state.state !== 'off').slice(0, 3).map((d) => <DeviceRow key={d.id} d={d} home={home} />)}
        {sp.ev && <EvRow home={home} h={snap.time.h} />}
      </div>
      <Events id={sp.id} />
    </>
  )
}

function DevicesTab({ home, h }: { home: Home; h: number }) {
  const sp = home.spec
  const st = home.st
  const ev = sp.ev
  const act = (dev: string, a: string) => quiet(api.device(sp.id, dev, a))
  return (
    <>
      <div className="pcard">
        <h4>Termostat</h4>
        <div className="prow"><span>Gündüz (06–23)</span><Stepper value={n(st.setpoint_day, 1)} unit="°" onMinus={() => quiet(api.thermostat(sp.id, st.setpoint_day - 0.5))} onPlus={() => quiet(api.thermostat(sp.id, st.setpoint_day + 0.5))} /></div>
        <div className="prow"><span>Gece (23–06)</span><Stepper value={n(st.setpoint_night, 1)} unit="°" onMinus={() => quiet(api.thermostat(sp.id, undefined, st.setpoint_night - 0.5))} onPlus={() => quiet(api.thermostat(sp.id, undefined, st.setpoint_night + 0.5))} /></div>
        <div className="note-p">{sp.heating_label} · şu an {kw(st.heat_kw)} · içeride {n(st.indoor_c, 1)} °C. Hedef sıcaklık düştükçe ısıtma tüketimi azalır.</div>
      </div>
      {sp.battery_kwh > 0 && (
        <div className="pcard">
          <h4>Ev bataryası · {n(sp.battery_kwh, 0)} kWh</h4>
          <div className="prow"><span>Doluluk</span><em>%{n((st.soc_kwh / sp.battery_kwh) * 100, 0)} · {st.bat_kw > 0.05 ? `şarj ${kw(st.bat_kw)}` : st.bat_kw < -0.05 ? `deşarj ${kw(-st.bat_kw)}` : 'beklemede'}</em></div>
          <div className="note-p">Yedek seviyesi: batarya bunun altına inmez (kesinti için saklanır)</div>
          <div className="seg">
            {[0.1, 0.3, 0.5, 0.8].map((r) => <button key={r} className={Math.abs(st.bat_reserve - r) < 0.01 ? 'on' : ''} onClick={() => quiet(api.battery(sp.id, r))}>%{r * 100}</button>)}
          </div>
        </div>
      )}
      <div className="devs">
        <h4>Cihazlar · {sp.id}</h4>
        {st.devices.map((d) => (
          <div key={d.id}>
            <DeviceRow d={d} home={home} />
            {(d.kind === 'washer' || d.kind === 'dishwasher' || d.kind === 'boiler') && (
              <div className="seg" style={{ margin: '6px 0 4px 45px' }}>
                {[13, 15, 17].filter((dl) => dl > h + 0.3).map((dl) => (
                  <button key={dl} className={d.state.state === 'waiting' && Math.round(d.state.deadline_h) === dl ? 'on' : ''} onClick={() => quiet(api.deviceAt(sp.id, d.id, 'start_solar', dl))}>Güneşte · en geç {dl}:00</button>
                ))}
                <button className={d.state.state === 'running' ? 'on' : ''} onClick={() => act(d.id, 'start_now')}>Hemen</button>
                <button onClick={() => act(d.id, 'cancel')}>İptal</button>
              </div>
            )}
          </div>
        ))}
      </div>
      {ev ? (
        <div className="pcard">
          <h4>Elektrikli araç</h4>
          <div style={{ marginTop: 4 }}><EvRow home={home} h={h} /></div>
          <div className="note-p">Bugünkü plan</div>
          {st.ev_trips.length === 0 && <div className="prow"><span>Yolculuk yok</span><em>{st.ev_stay_home ? 'bugün evde kalıyor' : 'araç evde duruyor'}</em></div>}
          {st.ev_trips.map((t, i) => (
            <div className="prow" key={i}>
              <span>{clock(t.depart_h)} → {clock(t.return_h)} · {t.kind}</span>
              <em>{n(t.kwh, 1)} kWh · {t.done ? 'tamamlandı' : t.started ? 'yolda' : 'planlı'}</em>
            </div>
          ))}
          <div className="seg">
            {st.ev_home ? (
              <>
                <button onClick={() => quiet(api.evPlan(sp.id, 'stay'))} className={st.ev_stay_home ? 'on' : ''}>Bugün evde kalsın</button>
                <button onClick={() => quiet(api.evPlan(sp.id, 'go'))}>Şimdi yola çık (~2 sa)</button>
              </>
            ) : (
              <button onClick={() => quiet(api.evPlan(sp.id, 'return'))}>Şimdi eve dön</button>
            )}
          </div>
          <div className="note-p">Hafta içi işe gidiş</div>
          <div className="prow"><span>Kalkış</span><Stepper value={clock(st.ev_depart_h)} onMinus={() => quiet(api.evPlan(sp.id, 'times', st.ev_depart_h - 0.5))} onPlus={() => quiet(api.evPlan(sp.id, 'times', st.ev_depart_h + 0.5))} /></div>
          <div className="prow"><span>Dönüş</span><Stepper value={clock(st.ev_return_h)} onMinus={() => quiet(api.evPlan(sp.id, 'times', undefined, st.ev_return_h - 0.5))} onPlus={() => quiet(api.evPlan(sp.id, 'times', undefined, st.ev_return_h + 0.5))} /></div>
          <div className="note-p">Şarj modu</div>
          <div className="seg">
            {([['night', 'Gece + güneş'], ['solar', 'Yalnız güneş'], ['now', 'Hemen'], ['off', 'Kapalı']] as const).map(([m, l]) => (
              <button key={m} className={st.ev_mode === m ? 'on' : ''} onClick={() => quiet(api.ev(sp.id, m))}>{l}</button>
            ))}
          </div>
          <div className="note-p">Hedef şarj</div>
          <div className="seg">
            {[0.6, 0.8, 1.0].map((t) => <button key={t} className={Math.abs(st.ev_target - t) < 0.01 ? 'on' : ''} onClick={() => quiet(api.evTarget(sp.id, t))}>%{t * 100}</button>)}
          </div>
          <div className="note-p">{n(ev.charger_kw, 1)} kW şarj ünitesi. Hafta içi çoğu gün işe gider; bazı günler ve hafta sonları evde kalır ya da gezmeye çıkar. Yolda batarya gidilen yola göre azalır (~0,165 kWh/km).</div>
        </div>
      ) : (
        <div className="pcard"><h4>Elektrikli araç</h4><div className="note-p">Bu evde kayıtlı araç yok.</div></div>
      )}
    </>
  )
}

function ShareTab({ home, snap }: { home: Home; snap: Snapshot }) {
  const id = home.spec.id
  const st = home.st
  const flows = snap.flows.filter((f) => f.from === id || f.to === id)
  const txs = snap.ledger.last.flatMap((b) => b.txs.filter((t) => t.from === id || t.to === id).map((t) => ({ t, b })))
  return (
    <>
      <div className="pcard">
        <div className="prow" style={{ alignItems: 'center' }}>
          <span>Komşularla paylaşım</span>
          <button className={`tog ${st.share ? 'on' : ''}`} aria-label="Paylaşımı aç/kapat" onClick={() => quiet(api.share(id, !st.share))} />
        </div>
        <div className="note-p">{st.share ? 'Fazla güneş enerjin önce ihtiyacı olan komşulara gider; her aktarım kayıt defterine yazılır.' : 'Paylaşım kapalı: fazla enerjin komşulara değil topluluk bataryasına ve şebekeye gider.'}</div>
      </div>
      <div className="today" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div>Bugün verilen<b>{kwh(st.today.shared_out_kwh, 2)}</b></div>
        <div>Bugün alınan<b>{kwh(st.today.shared_in_kwh, 2)}</b></div>
      </div>
      <div className="pcard">
        <h4>Şu an</h4>
        {flows.length === 0 && <div className="note-p">Şu anda bu evle ilgili paylaşım yok.</div>}
        {flows.map((f) => (
          <div className="prow" key={f.from + f.to}><span>{f.from === id ? `→ ${f.to}` : `${f.from} →`}</span><em>{kw(f.kw, 2)} · η {n(f.eta, 2)}</em></div>
        ))}
      </div>
      <div className="pcard">
        <h4>Kayıt defterindeki son tahsisler</h4>
        {txs.length === 0 && <div className="note-p">Son bloklarda bu eve ait tahsis yok.</div>}
        {txs.slice(0, 8).map(({ t, b }) => (
          <div className="prow" key={t.id}><span>#{t.id} · {t.from} → {t.to}</span><em>{kwh(t.kwh_delivered, 3)} · blok {b.height}</em></div>
        ))}
        <div className="note-p">Her 15 dakikalık tahsis, SHA-256 hash zincirine bağlı bir bloğa yazılır ve doğrulayıcı komitesi tarafından onaylanır.</div>
      </div>
    </>
  )
}

function AccountTab({ home }: { home: Home }) {
  const sp = home.spec
  const t = home.st.today
  return (
    <>
      <div className="pcard">
        <h4>Ev bilgileri</h4>
        <div className="prow"><span>Hane</span><em>{sp.occupants} kişi · fider {sp.feeder}</em></div>
        <div className="prow"><span>Çatı GES</span><em>{sp.pv_kwp > 0 ? `${n(sp.pv_kwp, 2)} kWp · ${sp.panels}× 435 W` : 'yok'}</em></div>
        <div className="prow"><span>Ev bataryası</span><em>{sp.battery_kwh > 0 ? `${n(sp.battery_kwh, 0)} kWh LFP · ${n(sp.battery_kw, 1)} kW` : 'yok'}</em></div>
        <div className="prow"><span>Isıtma</span><em>{sp.heating_label}</em></div>
        <div className="prow"><span>Araç</span><em>{sp.ev ? sp.ev.model : 'yok'}</em></div>
      </div>
      <div className="pcard">
        <h4>Bugünkü özet</h4>
        <div className="prow"><span>Üretim / tüketim</span><em>{kwh(t.pv_kwh)} / {kwh(t.load_kwh)}</em></div>
        <div className="prow"><span>Şebekeden alınan</span><em>{kwh(t.import_kwh)}</em></div>
        <div className="prow"><span>Şebekeye verilen</span><em>{kwh(t.export_kwh)}</em></div>
        <div className="prow"><span>Araç şarjı</span><em>{kwh(t.ev_kwh)}</em></div>
        <div style={{ marginTop: 8 }}><a className="pbtn" href="#rapor" onClick={(e) => { e.preventDefault(); openReport(`/api/report/ev-${sp.id}.pdf`) }} style={{ color: 'inherit', textDecoration: 'none' }}>PDF raporu aç</a></div>
      </div>
      <div className="note-p">Bu bir simülasyondur: gerçek elektrik aktarımı veya fatura yoktur. Değerleri Rust motoru üretir.</div>
    </>
  )
}

export function PhoneApp({ snap, homeId, setHomeId }: { snap: Snapshot; homeId: string; setHomeId: (id: string) => void }) {
  const [tab, setTab] = useState<Tab>('home')
  const home = snap.homes.find((h) => h.spec.id === homeId) ?? snap.homes[6]
  const w = snap.weather
  const tabs: [Tab, string, React.ReactNode][] = [
    ['home', 'Evim', <path key="a" d="M4 11l7-6 7 6v8H4z" />],
    ['devices', 'Cihazlar', <path key="b" d="M8 4v5M14 4v5M6 9h10v3a5 5 0 0 1-10 0zM11 17v3" />],
    ['share', 'Paylaşım', <path key="c" d="M5 8h12l-3-3M17 14H5l3 3" />],
    ['account', 'Hesap', <><circle key="d" cx="11" cy="8" r="3.5" /><path key="e" d="M4 19c1.5-3.5 4-5 7-5s5.5 1.5 7 5" /></>],
  ]
  return (
    <div className="phone">
      <div className="screen">
        <div className="island" />
        <div className="sbar"><span>{snap.time.clock}</span><span>5G ▮▮▮ 82%</span></div>
        <div className="p-scroll" key={tab}>
          <div className="p-head">
            <div>
              <small>Çamlık Mikro Şebekesi</small>
              <h2>
                Ev
                <select value={home.spec.id} onChange={(e) => setHomeId(e.target.value)} aria-label="Ev seç">
                  {snap.homes.map((h) => <option key={h.spec.id} value={h.spec.id}>{h.spec.id.slice(1)}</option>)}
                </select>
              </h2>
            </div>
            <div className="wx"><SunIcon night={w.sun_elev < -1} />{n(w.temp_c, 0)}°C · {sky(w.cloud, w.sun_elev)}</div>
          </div>
          {tab === 'home' && <HomeTab home={home} snap={snap} go={setTab} />}
          {tab === 'devices' && <DevicesTab home={home} h={snap.time.h} />}
          {tab === 'share' && <ShareTab home={home} snap={snap} />}
          {tab === 'account' && <AccountTab home={home} />}
        </div>
        <div className="tabs">
          {tabs.map(([k, l, p]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              <svg viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{p}</svg>
              {l}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
