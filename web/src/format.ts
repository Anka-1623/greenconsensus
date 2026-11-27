// Turkish number formatting helpers (decimal comma, thin grouping).

const nf = (d: number) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d })
const cache = new Map<number, Intl.NumberFormat>()

export function n(v: number | null | undefined, d = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  let f = cache.get(d)
  if (!f) cache.set(d, (f = nf(d)))
  // avoid "-0,0"
  const r = Math.abs(v) < 0.5 * 10 ** -d ? 0 : v
  return f.format(r)
}

export const kw = (v: number, d = 1) => `${n(v, d)} kW`
export const kwh = (v: number, d = 1) => `${n(v, d)} kWh`
export const pct = (v: number, d = 0) => `%${n(v, d)}`
export const signed = (v: number, d = 1) => (v > 0.05 ? '+' : '') + n(v, d)

export function clock(h: number): string {
  const m = Math.floor(h * 60)
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function sci(p: number): string {
  if (p === 0) return '0'
  if (p >= 0.001) return n(p, 4)
  const e = Math.floor(Math.log10(p))
  return `${n(p / 10 ** e, 2)}×10${superscript(e)}`
}

function superscript(e: number): string {
  const map: Record<string, string> = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' }
  return String(e)
    .split('')
    .map((c) => map[c] ?? c)
    .join('')
}

export const short = (hash: string) => `${hash.slice(0, 4)}…${hash.slice(-4)}`
