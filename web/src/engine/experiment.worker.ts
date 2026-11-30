// Runs the consensus experiment off the main thread (it blocks for tens of seconds in WebAssembly).
// Receives the parameters the engine produced, reports progress, and returns the result as JSON text.

const post = (m: unknown) => (self as unknown as Worker).postMessage(m)

self.onmessage = async (ev: MessageEvent<{ params: string }>) => {
  try {
    const m = await import('../wasm/gc_wasm.js')
    await m.default()
    const json = m.runExperiment(ev.data.params, (p: number) => post({ type: 'progress', p }))
    post({ type: 'done', json })
  } catch (e) {
    post({ type: 'error', message: String(e) })
  }
}
