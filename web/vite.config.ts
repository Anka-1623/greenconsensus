import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The Rust engine (crates/gc-server) listens on 8787; Vite proxies /api to it during development.
const ENGINE = process.env.GC_ENGINE ?? 'http://127.0.0.1:8787'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': { target: ENGINE, changeOrigin: true } },
  },
})
