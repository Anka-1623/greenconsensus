// Per-device simulation session. The server keeps one independent simulation per id, so what this
// browser does (pause, speed, scenario, thermostat, a power cut in the city) never reaches another visitor.
//
// The id is random, lives in localStorage (same browser profile = same session in every tab) and is sent
// as `?sid=` so that plain links (PDF reports) and EventSource, which cannot set headers, work too.

const KEY = 'gc.session'
const VALID = /^[A-Za-z0-9_-]{16,64}$/

function randomId(): string {
  const b = new Uint8Array(16)
  crypto.getRandomValues(b) // available in insecure contexts too, unlike crypto.randomUUID()
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

function load(): string {
  try {
    const v = localStorage.getItem(KEY)
    if (v && VALID.test(v)) return v
    const n = randomId()
    localStorage.setItem(KEY, n)
    return n
  } catch {
    return randomId() // storage blocked: the session lives as long as this page does
  }
}

export const sessionId = load()

/** `/api/x` → `/api/x?sid=…` (or `&sid=…` when the path already has a query). */
export const apiUrl = (path: string) => `${path}${path.includes('?') ? '&' : '?'}sid=${sessionId}`

export const apiFetch = (path: string, init?: RequestInit) => fetch(apiUrl(path), init)
