// Small SVG line chart: one y-axis, recessive grid, 2px lines, legend for >= 2 series, crosshair + tooltip on hover.
import { useLayoutEffect, useRef, useState } from 'react'
import { n } from '../format'

export interface Series {
  name: string
  color: string
  values: (number | null)[]
}

interface Props {
  xs: number[]
  series: Series[]
  height?: number
  unit: string
  log?: boolean
  xFmt?: (x: number) => string
  yFmt?: (y: number) => string
  marker?: { x: number; label: string }
  yMin?: number
  light?: boolean
}

export function LineChart({ xs, series, height = 150, unit, log, xFmt = (x) => String(x), yFmt = (y) => n(y, 0), marker, yMin, light }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(400)
  const [hover, setHover] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const L = 40
  const R = 10
  const T = 8
  const B = 20
  const H = height
  const iw = Math.max(10, w - L - R)
  const ih = H - T - B
  if (!xs.length) return <div ref={ref} style={{ height: H }} className="note">Veri bekleniyor…</div>
  const x0 = xs[0]
  const x1 = xs[xs.length - 1] === x0 ? x0 + 1 : xs[xs.length - 1]
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null && Number.isFinite(v)))
  let lo: number
  let hi: number
  if (log) {
    const pos = all.filter((v) => v > 0)
    lo = Math.floor(Math.log10(Math.min(...pos, 1)))
    hi = 0
    lo = Math.max(lo, -16)
  } else {
    lo = yMin ?? Math.min(0, ...all)
    hi = Math.max(...all, lo + 1) * 1.08
  }
  const X = (x: number) => L + ((x - x0) / (x1 - x0)) * iw
  const Y = (v: number) => {
    if (log) {
      const lv = v <= 0 ? lo : Math.max(lo, Math.log10(v))
      return T + ((hi - lv) / (hi - lo)) * ih
    }
    return T + ((hi - v) / (hi - lo)) * ih
  }
  const step = Math.max(1, Math.ceil((hi - lo) / 4))
  const ticks = log
    ? Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => hi - i * step).map((e) => ({ v: 10 ** e, y: T + ((hi - e) / (hi - lo)) * ih, t: e === 0 ? '1' : `1e${e}` }))
    : Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4).map((v) => ({ v, y: Y(v), t: yFmt(v) }))
  const xt = 5
  const xticks = Array.from({ length: xt }, (_, i) => x0 + ((x1 - x0) * i) / (xt - 1))
  const path = (vals: (number | null)[]) => {
    let d = ''
    let pen = false
    vals.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) {
        pen = false
        return
      }
      d += `${pen ? 'L' : 'M'}${X(xs[i]).toFixed(1)} ${Y(v).toFixed(1)} `
      pen = true
    })
    return d
  }
  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const r = (e.target as SVGRectElement).getBoundingClientRect()
    const fx = (e.clientX - r.left) / r.width
    const xv = x0 + fx * (x1 - x0)
    let best = 0
    xs.forEach((x, i) => {
      if (Math.abs(x - xv) < Math.abs(xs[best] - xv)) best = i
    })
    setHover(best)
  }
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {series.length > 1 && (
        <div className="clegend">
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
          <span style={{ marginLeft: 'auto' }}>{unit}</span>
        </div>
      )}
      <svg className="chart" width={w} height={H}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={L} x2={L + iw} y1={t.y} y2={t.y} stroke={light ? "#eee9df" : "#202a35"} />
            <text x={L - 6} y={t.y + 3} textAnchor="end">
              {t.t}
            </text>
          </g>
        ))}
        {xticks.map((x, i) => (
          <text key={i} x={X(x)} y={H - 5} textAnchor={i === 0 ? 'start' : i === xt - 1 ? 'end' : 'middle'}>
            {xFmt(x)}
          </text>
        ))}
        {marker && (
          <g>
            <line x1={X(marker.x)} x2={X(marker.x)} y1={T} y2={T + ih} stroke="#3ddc97" strokeDasharray="3 3" />
            <text x={X(marker.x) + 4} y={T + 10} style={{ fill: '#3ddc97' }}>
              {marker.label}
            </text>
          </g>
        )}
        {series.map((s) => (
          <path key={s.name} d={path(s.values)} stroke={s.color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {hover !== null && (
          <g>
            <line x1={X(xs[hover])} x2={X(xs[hover])} y1={T} y2={T + ih} stroke="#5c6976" />
            {series.map((s) => {
              const v = s.values[hover]
              return v === null || !Number.isFinite(v) ? null : <circle key={s.name} cx={X(xs[hover])} cy={Y(v)} r={4} fill={s.color} stroke={light ? "#fff" : "#141a21"} strokeWidth={2} />
            })}
          </g>
        )}
        <rect x={L} y={T} width={iw} height={ih} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      {hover !== null && (
        <div className={`tip ${light ? "tip-light" : ""}`} style={{ left: Math.min(X(xs[hover]) + 10, w - 150), top: 20 }}>
          <div className="mu">{xFmt(xs[hover])}</div>
          {series.map((s) => (
            <div key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}: {s.values[hover] === null ? '—' : log ? (s.values[hover] as number).toExponential(2) : yFmt(s.values[hover] as number)} {log ? '' : unit}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
