import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    resolve: { alias: { '@': resolve('src/renderer/src') } },
    server: { host: '127.0.0.1' },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'local-fast-refresh-policy',
        apply: 'serve',
        transformIndexHtml(html) {
          // Vite injects an inline React refresh preamble and hot styles during development.
          return html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
            .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
            .replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:*")
        },
      },
    ],
  },
})
