import { useEffect, useRef, useState } from 'react'
import type { EventItem, HomeSample, Sample, Scenario, Snapshot } from './types'

export type Conn = 'connecting' | 'live' | 'down'

/** Live snapshots from the Rust engine over Server-Sent Events. */
export function useEngine() {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [conn, setConn] = useState<Conn>('connecting')
  useEffect(() => {
    let es: EventSource | null = null
    let retry: number | undefined
    const open = () => {
      es = new EventSource('/api/stream')
      es.onmessage = (e) => {
        setSnap(JSON.parse(e.data))
        setConn('live')
      }
      es.onerror = () => {
        setConn('down')
        es?.close()
        retry = window.setTimeout(open, 1500)
      }
    }
    open()
    return () => {
      es?.close()
      window.clearTimeout(retry)
    }
  }, [])
  return { snap, conn }
}

/** History samples (5 sim-minutes each), refreshed every few seconds. */
export function useHistory(every = 4000) {
  const [samples, setSamples] = useState<Sample[]>([])
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    const load = () =>
      fetch('/api/history')
        .then((r) => r.json())
        .then((d) => {
          if (!alive.current) return
          setSamples(d.samples)
          scenarioCache = d.scenarios
        })
        .catch(() => {})
    load()
    const id = window.setInterval(load, every)
    return () => {
      alive.current = false
      window.clearInterval(id)
    }
  }, [every])
  return samples
}

let scenarioCache: Scenario[] = []
export const scenarios = () => scenarioCache

export async function post<T = unknown>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error ?? r.statusText)
  return j
}

export const cityCtl = (b: Record<string, unknown>) => post('/api/city/control', b).catch(() => {})

export const api = {
  control: (b: { speed?: number; paused?: boolean; scenario?: string; reset?: boolean }) => post('/api/control', b),
  device: (home: string, dev: string, action: string) => post(`/api/home/${home}/device/${dev}`, { action }),
  ev: (home: string, mode: string, target?: number) => post(`/api/home/${home}/ev`, { mode, target }),
  evTarget: (home: string, target: number) => post(`/api/home/${home}/ev`, { target }),
  evPlan: (home: string, action: string, depart?: number, ret?: number) => post(`/api/home/${home}/ev`, { action, depart, return: ret }),
  deviceAt: (home: string, dev: string, action: string, deadline: number) => post(`/api/home/${home}/device/${dev}`, { action, deadline }),
  thermostat: (home: string, day?: number, night?: number) => post(`/api/home/${home}/thermostat`, { day, night }),
  battery: (home: string, reserve: number) => post(`/api/home/${home}/battery`, { reserve }),
  share: (home: string, enabled: boolean) => post(`/api/home/${home}/share`, { enabled }),
}

/** Per-home 24 h samples and events (phone). */
export function useHomeHistory(id: string, every = 3000) {
  const [d, setD] = useState<{ samples: HomeSample[]; events: EventItem[] }>({ samples: [], events: [] })
  useEffect(() => {
    let alive = true
    const load = () =>
      fetch(`/api/home/${id}/history`)
        .then((r) => r.json())
        .then((x) => alive && setD(x))
        .catch(() => {})
    load()
    const t = window.setInterval(load, every)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [id, every])
  return d
}
