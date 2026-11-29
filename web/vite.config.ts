import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The Rust engine (crates/gc-server) listens on 8787; Vite proxies /api to it during development.
const ENGINE = process.env.GC_ENGINE ?? 'http://127.0.0.1:8787'

// VITE_ENGINE=wasm builds the UI with the Rust engine compiled to WebAssembly running in the page (no server;
// what the static host serves). Any other value talks to the server, and then the wasm engine is left out of
// the bundle entirely by aliasing its module to an empty stand-in.
const WASM = process.env.VITE_ENGINE === 'wasm'
const stub = fileURLToPath(new URL('./src/engine/local.stub.ts', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: WASM ? [] : [{ find: /^(?:\.{1,2}\/)+engine\/local$/, replacement: stub }],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': { target: ENGINE, changeOrigin: true } },
  },
})
