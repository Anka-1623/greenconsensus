// "Şebeke haritası": live single-line diagram (2D). Lines animate in the direction of power flow,
// stroke width follows magnitude, breakers toggle the city controls, every element is selectable.
import { cityCtl } from '../api'
import { n } from '../format'
import type { Pick, Snapshot } from '../types'

const COL = { hv: '#4cc3ff', mv: '#6ea8d8', lv: '#3fb8a8', fossil: '#ff8a5b', sun: '#f5a524', wind: '#a78bfa', green: '#3ddc97', load: '#c3cdd6', red: '#ff6b6b', dim: '#3a4654' }
const mw = (kw: number) => (Math.abs(kw) >= 1000 ? `${n(kw / 1000, 2)} MW` : `${n(kw, Math.abs(kw) < 10 ? 2 : 0)} kW`)

/** A line whose dashes move with the power flow. `p` > 0 flows along the drawn direction. */
function Line({ d, p, scale, color, open, label, lx, ly }: { d: string; p: number; scale: number; color: string; open?: boolean; label?: string; lx?: number; ly?: number }) {
  const mag = Math.min(1, Math.abs(p) / scale)
  const live = !open && Math.abs(p) > scale * 0.003
  const w = 2 + mag * 5
  const col = open ? COL.dim : color
  return (
    <g>
      <path d={d} stroke={col} strokeOpacity={0.25} strokeWidth={w + 4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d={d}
        stroke={col}
        strokeWidth={w}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={live ? '9 8' : undefined}
        className={live ? 'flowline' : ''}
        style={live ? { animationDuration: `${Math.max(0.35, 2.4 - mag * 2)}s`, animationDirection: p >= 0 ? 'normal' : 'reverse' } : { opacity: 0.6 }}
      />
      {label && lx !== undefined && (
        <text x={lx} y={ly} className="sld-val" style={{ fill: col }}>
          {label}
        </text>
      )}
    </g>
  )
}

function Breaker({ x, y, closed, onClick, title }: { x: number; y: number; closed: boolean; onClick?: () => void; title: string }) {
  return (
    <g className={onClick ? 'sld-click sld-brk' : ''} onClick={onClick}>
      <title>{title}</title>
      <rect x={x - 9} y={y - 9} width={18} height={18} rx={3} fill={closed ? '#e6edf3' : '#141a21'} stroke={closed ? '#e6edf3' : COL.red} strokeWidth={2} />
      {!closed && <path d={`M${x - 5} ${y + 5}L${x + 5} ${y - 5}`} stroke={COL.red} strokeWidth={2} />}
    </g>
  )
}

function Box({ x, y, w, h = 56, title, sub, color, sel, onClick, warn }: { x: number; y: number; w: number; h?: number; title: string; sub: string; color: string; sel?: boolean; onClick?: () => void; warn?: boolean }) {
  return (
    <g className="sld-click" onClick={onClick}>
      <rect x={x} y={y} width={w} height={h} rx={8} fill={warn ? '#2c1416' : '#18202a'} stroke={sel ? '#e6edf3' : warn ? COL.red : '#2c3946'} strokeWidth={sel ? 2.2 : 1.2} />
      <rect x={x} y={y} width={4} height={h} rx={2} fill={color} />
      <text x={x + 12} y={y + 22} className="sld-t">{title}</text>
      <text x={x + 12} y={y + 42} className="sld-s" style={{ fill: warn ? '#ff9b9b' : color }}>{sub}</text>
    </g>
  )
}

function Xfmr({ x, y, top, bottom, sel }: { x: number; y: number; top: string; bottom: string; sel: boolean }) {
  return (
    <>
      <circle cx={x} cy={y} r={14} fill="#141a21" stroke={sel ? '#fff' : top} strokeWidth={2.4} />
      <circle cx={x} cy={y + 19} r={14} fill="none" stroke={sel ? '#fff' : bottom} strokeWidth={2.4} />
    </>
  )
}

export function GridDiagram({ snap, pick, onPick }: { snap: Snapshot; pick: Pick; onPick: (p: Pick) => void }) {
  const c = snap.city
  const T = snap.totals
  const ctl = c.ctl
  const D = Object.fromEntries(c.districts.map((d) => [d.id, d]))
  const isSel = (t: Pick['type'], id: string) => pick.type === t && pick.id === id
  const grid = c.import_kw - c.export_kw
  const tm = grid + c.plant_kw
  const HV = 168
  const MV = 300
  const LV = 590
  const feeders: { id: string; x: number; label: string }[] = [
    { id: 'plaza', x: 290, label: 'Plazalar' },
    { id: 'merkez', x: 388, label: 'Merkez' },
    { id: 'yeni', x: 486, label: 'Yeni Mah.' },
    { id: 'toki', x: 584, label: 'Toplu kon.' },
    { id: 'avm', x: 682, label: 'AVM' },
    { id: 'osb', x: 780, label: 'OSB' },
  ]
  const homeX = (i: number) => 522 + (i % 10) * 46
  const renew = c.ges2_kw + c.res2_kw + c.rooftop_kw + T.rooftop_kw + T.ges_kw + T.res_kw
  return (
    <svg className="sld" viewBox="0 0 1000 920" preserveAspectRatio="xMidYMid meet">
      {/* ---------- 154 kV ---------- */}
      <text x={24} y={30} className="sld-h">154 kV · iletim</text>
      <Box x={24} y={44} w={190} title="Ulusal şebeke" sub={!ctl.grid_connected ? 'bağlantı kesik' : grid > 1 ? `alım ${mw(grid)}` : grid < -1 ? `veriş ${mw(-grid)}` : 'dengede'} color={COL.hv} warn={!ctl.grid_connected} sel={isSel('asset', 'TM-1')} onClick={() => onPick({ type: 'asset', id: 'TM-1' })} />
      <Line d={`M119 100 V${HV}`} p={grid} scale={8000} color={COL.hv} open={!ctl.grid_connected} />
      <Breaker x={119} y={134} closed={ctl.grid_connected} title="Ulusal şebeke kesicisi (tıkla: aç/kapat)" onClick={() => cityCtl({ grid_connected: !ctl.grid_connected })} />
      <Box x={244} y={44} w={230} title="DGKÇS-1 · doğalgaz" sub={ctl.plant_enabled ? `${mw(c.plant_kw)} · CO₂ ${n((c.plant_kw * c.ef_gas) / 1000, 1)} t/sa` : 'devre dışı (arıza)'} color={COL.fossil} warn={!ctl.plant_enabled} sel={isSel('asset', 'DGKÇS-1')} onClick={() => onPick({ type: 'asset', id: 'DGKÇS-1' })} />
      <Line d={`M359 100 V${HV}`} p={c.plant_kw} scale={24000} color={COL.fossil} open={!ctl.plant_enabled} />
      <Breaker x={359} y={134} closed={ctl.plant_enabled} title="Santral kesicisi (tıkla: aç/kapat)" onClick={() => cityCtl({ plant_enabled: !ctl.plant_enabled })} />
      <path d={`M24 ${HV} H474`} stroke={COL.hv} strokeWidth={6} strokeLinecap="round" />
      {/* TM-1 */}
      <g className="sld-click" onClick={() => onPick({ type: 'asset', id: 'TM-1' })}>
        <Line d={`M240 ${HV} V${HV + 20}`} p={tm} scale={20000} color={COL.hv} />
        <Xfmr x={240} y={HV + 34} top={COL.hv} bottom={COL.mv} sel={isSel('asset', 'TM-1')} />
        <Line d={`M240 ${HV + 67} V${MV}`} p={tm} scale={20000} color={COL.mv} />
        <text x={266} y={HV + 40} className="sld-t">TM-1 · 154/34,5 kV · {c.tm_rated_mva} MVA</text>
        <text x={266} y={HV + 60} className="sld-s" style={{ fill: COL.mv }}>{n(c.tm_mva, 2)} MVA · %{n((c.tm_mva / c.tm_rated_mva) * 100, 0)} yük</text>
      </g>
      {/* balance */}
      <g transform="translate(520 44)">
        <rect width={456} height={190} rx={10} fill="#141a21" stroke="#24303c" />
        <text x={18} y={30} className="sld-h">Anlık denge</text>
        {([
          ['Şehir + Çamlık tüketimi', mw(c.load_kw + T.load_kw), COL.load],
          ['Yenilenebilir (güneş + rüzgâr)', mw(renew), COL.green],
          ['Doğalgaz (DGKÇS-1)', mw(c.plant_kw), COL.fossil],
          ['Ulusal şebeke', ctl.grid_connected ? `${grid >= 0 ? 'alım' : 'veriş'} ${mw(Math.abs(grid))}` : 'ada modu', ctl.grid_connected ? COL.hv : COL.red],
          ['CO₂ salımı', `${n(c.co2_kg_h / 1000, 2)} t/sa`, COL.fossil],
          ['Karşılanamayan', mw(c.unserved_kw), c.unserved_kw > 1 ? COL.red : COL.dim],
        ] as const).map(([k, v, col], i) => (
          <g key={k} transform={`translate(18 ${58 + i * 22})`}>
            <rect y={-10} width={10} height={10} rx={2} fill={col} />
            <text x={20} className="sld-s" style={{ fill: '#9fb0bf' }}>{k}</text>
            <text x={420} textAnchor="end" className="sld-val" style={{ fill: '#e6edf3' }}>{v}</text>
          </g>
        ))}
      </g>

      {/* ---------- 34.5 kV ---------- */}
      <text x={264} y={MV - 14} className="sld-h">34,5 kV · dağıtım fiderleri</text>
      <path d={`M24 ${MV} H976`} stroke={COL.mv} strokeWidth={5} strokeLinecap="round" />
      <Line d={`M76 ${MV} V410`} p={-c.ges2_kw} scale={4000} color={COL.sun} open={!ctl.ges2_enabled} label={mw(c.ges2_kw)} lx={86} ly={375} />
      <Breaker x={76} y={MV + 30} closed={ctl.ges2_enabled} title="GES-2 kesicisi (tıkla)" onClick={() => cityCtl({ ges2_enabled: !ctl.ges2_enabled })} />
      <Box x={24} y={410} w={104} title="GES-2" sub={ctl.ges2_enabled ? '4 MWp' : 'arıza'} color={COL.sun} warn={!ctl.ges2_enabled} sel={isSel('asset', 'GES-2')} onClick={() => onPick({ type: 'asset', id: 'GES-2' })} />
      <Line d={`M188 ${MV} V410`} p={-c.res2_kw} scale={10000} color={COL.wind} open={!ctl.res2_enabled} label={mw(c.res2_kw)} lx={198} ly={375} />
      <Breaker x={188} y={MV + 30} closed={ctl.res2_enabled} title="RES-2 kesicisi (tıkla)" onClick={() => cityCtl({ res2_enabled: !ctl.res2_enabled })} />
      <Box x={138} y={410} w={100} title="RES-2" sub={ctl.res2_enabled ? `${n(snap.weather.wind_ms)} m/s` : 'bakımda'} color={COL.wind} warn={!ctl.res2_enabled} sel={isSel('asset', 'RES-2')} onClick={() => onPick({ type: 'asset', id: 'RES-2' })} />
      {feeders.map((f) => {
        const d = D[f.id]
        if (!d) return null
        const shed = d.shed > 0.001
        const served = d.load_kw * (1 - d.shed)
        return (
          <g key={f.id}>
            <Line d={`M${f.x} ${MV} V410`} p={served} scale={f.id === 'osb' ? 6000 : 2500} color={shed ? COL.red : COL.load} label={mw(served)} lx={f.x + 10} ly={375} />
            <Breaker x={f.x} y={MV + 30} closed={d.shed < 0.999} title={`${d.name} fideri${shed ? ` · yük atıldı %${n(d.shed * 100, 0)}` : ''}`} />
            <Box x={f.x - 45} y={410} w={90} title={f.label} sub={shed ? `kesinti %${n(d.shed * 100, 0)}` : d.pv_kw > 1 ? `GES ${mw(d.pv_kw)}` : `${d.buildings} bina`} color={shed ? COL.red : COL.load} warn={shed} sel={isSel('district', f.id)} onClick={() => onPick({ type: 'district', id: f.id })} />
          </g>
        )
      })}
      <Line d={`M900 ${MV} V400`} p={c.camlik_kw} scale={300} color={COL.green} label={`${c.camlik_kw >= 0 ? '↓' : '↑'} ${mw(Math.abs(c.camlik_kw))}`} lx={910} ly={375} />
      <Breaker x={900} y={MV + 30} closed title="Çamlık fideri" />
      <g className="sld-click" onClick={() => onPick({ type: 'asset', id: 'TR-1' })}>
        <Xfmr x={900} y={414} top={COL.mv} bottom={COL.lv} sel={isSel('asset', 'TR-1')} />
        <text x={924} y={420} className="sld-t">TR-1</text>
        <text x={924} y={440} className="sld-s" style={{ fill: COL.lv }}>400 kVA</text>
        <text x={924} y={458} className="sld-s" style={{ fill: COL.lv }}>%{n(T.tr_load_pct, 0)} yük</text>
      </g>
      <Line d={`M900 447 V${LV}`} p={T.tr_kw} scale={300} color={COL.lv} />

      {/* ---------- 0.4 kV Çamlık ---------- */}
      <text x={300} y={LV - 14} className="sld-h">0,4 kV · Çamlık mikro şebekesi</text>
      <path d={`M300 ${LV} H976`} stroke={COL.lv} strokeWidth={5} strokeLinecap="round" />
      {([
        ['GES-1', 330, -T.ges_kw, COL.sun, mw(T.ges_kw), 80],
        ['RES-1', 404, -T.res_kw, COL.wind, mw(T.res_kw), 40],
        ['BAT', 478, T.cbat_kw, COL.green, `%${n(T.cbat_pct, 0)} ${T.cbat_kw > 0.1 ? '↑' : T.cbat_kw < -0.1 ? '↓' : ''}`, 100],
      ] as const).map(([id, x, p, col, sub, sc]) => (
        <g key={id}>
          <Line d={`M${x} ${LV} V${LV + 80}`} p={p} scale={sc} color={col} />
          <Box x={x - 35} y={LV + 80} w={70} title={id} sub={sub} color={col} sel={isSel('asset', id)} onClick={() => onPick({ type: 'asset', id })} />
        </g>
      ))}
      {(['A', 'B'] as const).map((f, k) => {
        const y = LV + 60 + k * 128
        const fkw = f === 'A' ? T.feeder_a_kw : T.feeder_b_kw
        const x0 = 520
        return (
          <g key={f}>
            <Line d={`M${x0 + k * 14} ${LV} V${y} H976`} p={-fkw} scale={40} color={COL.lv} />
            <text x={x0 + 30} y={y - 10} className="sld-s" style={{ fill: COL.lv }}>Fider {f} · {f === 'A' ? 'E01–E10' : 'E11–E20'} · {fkw >= 0 ? 'veriş ↑' : 'alım ↓'} {n(Math.abs(fkw), 1)} kW</text>
            {snap.homes.slice(k * 10, k * 10 + 10).map((h, i) => {
              const r = h.st.residual_kw
              const col = r > 0.05 ? COL.green : r < -0.05 ? COL.sun : COL.dim
              const x = homeX(i) + 40
              const sel = isSel('home', h.spec.id)
              return (
                <g key={h.spec.id} className="sld-click" onClick={() => onPick({ type: 'home', id: h.spec.id })}>
                  <title>{`${h.spec.id} · ${r >= 0 ? 'veriyor' : 'alıyor'} ${n(Math.abs(r), 2)} kW`}</title>
                  <Line d={`M${x} ${y} V${y + 26}`} p={-r} scale={6} color={col} />
                  <path d={`M${x - 16} ${y + 40} L${x} ${y + 26} L${x + 16} ${y + 40} V${y + 62} H${x - 16} Z`} fill={sel ? '#2a3644' : '#18202a'} stroke={sel ? '#fff' : col} strokeWidth={1.8} />
                  <text x={x} y={y + 57} textAnchor="middle" className="sld-home">{h.spec.id.slice(1)}</text>
                  <text x={x} y={y + 80} textAnchor="middle" className="sld-hv" style={{ fill: col }}>{r > 0.05 ? '+' : ''}{n(r, 1)}</text>
                </g>
              )
            })}
          </g>
        )
      })}
      <text x={24} y={908} className="sld-s" style={{ fill: '#5c6976' }}>Kesik çizgiler güç akışı yönünde hareket eder, kalınlık gücü gösterir. Kesiciye tıkla: aç/kapat. Kutulara tıkla: ayrıntı.</text>
    </svg>
  )
}
