// Stand-in for ./local.ts in builds that talk to the Rust server (the default). vite.config.ts aliases the
// real module to this file unless VITE_ENGINE=wasm, so the WebAssembly engine, its worker and the 4 MB wasm
// file are not part of that bundle at all. Keep the exports in step with ./local.ts.

export const LOCAL = false

const off = () => Promise.reject(new Error('yerel motor bu derlemede kapalı'))

export const getEngine = off
export const localFetch = off
