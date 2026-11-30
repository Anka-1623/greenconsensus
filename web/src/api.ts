import { useEffect, useRef, useState } from 'react'
import { LOCAL, getEngine } from './engine/local'
import { apiFetch, apiUrl } from './session'
import type { EventItem, HomeSample, Sample, Scenario, Snapshot } from './types'

/** `full`: the server is up but has no free session slot (HTTP 503); `down`: unreachable. */
export type Conn = 'connecting' | 'live' | 'down' | 'full'

/** The engine runs in this page (WebAssembly): tick it ourselves instead of listening to a server. */
function runLocal(setSnap: (s: Snapshot) => void, setConn: (c: Conn) => void): () => void {
  let alive = true
  let timer: number | undefined
  getEngine()
    .then((eng) => {
      if (!alive) return
      let last = performance.now()
      setSnap(JSON.parse(eng.snapshot()))
      setConn('live')
      // A hidden tab does not advance (like the server did for an unwatched session) and resumes where it was.
      timer = window.setInterval(() => {
        const now = performance.now()
        const dt = Math.min(now - last, 500)
        last = now
        if (document.hidden) return
        setSnap(JSON.parse(eng.tick(dt)))
      }, 250)
    })
    .catch((e) => {
      console.error('yerel motor yüklenemedi:', e)
      if (alive) setConn('down')
    })
  return () => {
    alive = false
    window.clearInterval(timer)
  }
}

/** A tab hidden for this long stops streaming; the server then freezes the session until the tab is back. */
const HIDDEN_GRACE_MS = 20000

/** Live snapshots from the Rust engine over Server-Sent Events. */
export function useEngine() {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [conn, setConn] = useState<Conn>('connecting')
  useEffect(() => {
    if (LOCAL) return runLocal(setSnap, setConn)
    let es: EventSource | null = null
    let retry: number | undefined
    let hiddenTimer: number | undefined
    let asleep = false // stream closed on purpose because the tab was hidden

    const open = () => {
      asleep = false
      es = new EventSource(apiUrl('/api/stream'))
      es.onmessage = (e) => {
        setSnap(JSON.parse(e.data))
        setConn('live')
      }
      es.onerror = () => {
        es?.close()
        // EventSource hides the status code; ask the server whether it is full or really down.
        apiFetch('/api/session')
          .then((r) => setConn(r.status === 503 ? 'full' : 'down'))
          .catch(() => setConn('down'))
        retry = window.setTimeout(open, 5000)
      }
    }

    // A forgotten background tab should not cost the server a frame four times a second. Nobody watching
    // means the session's time stands still; coming back resumes exactly where it was.
    const onVisibility = () => {
      if (document.hidden) {
        hiddenTimer = window.setTimeout(() => {
          asleep = true
          es?.close()
          window.clearTimeout(retry)
        }, HIDDEN_GRACE_MS)
      } else {
        window.clearTimeout(hiddenTimer)
        if (asleep) open()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    open()
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      es?.close()
      window.clearTimeout(retry)
      window.clearTimeout(hiddenTimer)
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
      apiFetch('/api/history')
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
  const r = await apiFetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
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
      apiFetch(`/api/home/${id}/history`)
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
