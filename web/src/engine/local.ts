// The in-browser engine: the same Rust simulation, compiled to WebAssembly, running inside this page.
// No server is involved: every page (device) owns exactly one independent simulation, so nothing one
// visitor does can reach another, and a static host (Vercel) is enough.
//
// It speaks the same /api/... URLs as the server, so the rest of the UI does not know the difference.
// Enabled at build time with VITE_ENGINE=wasm; otherwise this file is dead code and the wasm is not bundled.

import type { WasmEngine } from '../wasm/gc_wasm'

export const LOCAL = import.meta.env.VITE_ENGINE === 'wasm'

let engine: Promise<WasmEngine> | null = null

/** Loads the WebAssembly module and builds this page's simulation (once). */
export function getEngine(): Promise<WasmEngine> {
  if (!LOCAL) return Promise.reject(new Error('yerel motor bu derlemede kapalı'))
  engine ??= (async () => {
    const m = await import('../wasm/gc_wasm.js')
    await m.default()
    return new m.WasmEngine()
  })()
  return engine
}

/** The CPU-heavy consensus experiment runs in a Web Worker so the UI keeps responding. */
function startExperimentWorker(eng: WasmEngine, paramsJson: string) {
  if (!LOCAL) return
  const w = new Worker(new URL('./experiment.worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = (ev: MessageEvent<{ type: string; p?: number; json?: string; message?: string }>) => {
    const d = ev.data
    if (d.type === 'progress') eng.exp_progress(d.p ?? 0)
    else if (d.type === 'done') {
      eng.exp_finish(d.json ?? '')
      w.terminate()
    } else {
      console.error('deney işçisi hatası:', d.message)
      eng.exp_abort()
      w.terminate()
    }
  }
  w.onerror = () => {
    eng.exp_abort()
    w.terminate()
  }
  w.postMessage({ params: paramsJson })
}

/** `fetch` for the /api/... URLs, answered by the local engine. */
export async function localFetch(path: string, init?: RequestInit): Promise<Response> {
  const eng = await getEngine()
  const method = (init?.method ?? 'GET').toUpperCase()
  const body = typeof init?.body === 'string' ? init.body : ''
  const r = eng.request(method, path, body)
  const status = r.status
  const type = r.contentType
  try {
    if (type === 'application/pdf') return new Response(r.body as BlobPart, { status, headers: { 'content-type': type } })
    const text = r.text
    // Starting the experiment hands its parameters to the worker; the UI only needs the usual {ok:true}.
    if (method === 'POST' && path.startsWith('/api/consensus/experiment') && status === 200) {
      startExperimentWorker(eng, JSON.stringify(JSON.parse(text).params))
      return new Response(JSON.stringify({ ok: true }), { status, headers: { 'content-type': type } })
    }
    return new Response(text, { status, headers: { 'content-type': type } })
  } finally {
    r.free()
  }
}
