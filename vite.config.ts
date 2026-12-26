import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** The built app may only load its own files, so pasted content can never call out. */
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
      },
    },
  ],
}

/** Excalidraw's own fonts, served from here so it never asks the internet for them. The Chinese one is 12 MB, so the system's is used instead. */
const drawingFonts: Plugin = (() => {
  const from = fileURLToPath(new URL('./node_modules/@excalidraw/excalidraw/dist/prod/fonts/', import.meta.url))
  const files = readdirSync(from, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.woff2') && !f.startsWith('Xiaolai'))
    .map((f) => f.replaceAll('\\', '/'))
  return {
    name: 'drawing-fonts',
    configureServer: (server) =>
      void server.middlewares.use('/fonts/', (req, res, next) => {
        const file = files.find((f) => f === decodeURIComponent((req.url ?? '').slice(1).split('?')[0]))
        if (!file) return next()
        res.setHeader('content-type', 'font/woff2')
        res.end(readFileSync(from + file))
      }),
    generateBundle() {
      for (const f of files) this.emitFile({ type: 'asset', fileName: `fonts/${f}`, source: readFileSync(from + f) })
    },
  }
})()

export default defineConfig({
  plugins: [react(), tailwindcss(), drawingFonts, contentSecurityPolicy],
  // Notes are saved per address, so the port must not drift.
  server: { port: 5199, strictPort: true },
  preview: { port: 5199, strictPort: true },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
