import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const ROOT_DATA_DIR = path.resolve(__dirname, '../data')

const DATA_FILES = [
  'radicals.json',
  'hanzi.json',
  'vocab.json',
  'dictionary.json',
  'anki_progress.json',
] as const

/**
 * Serve ../data/*.json at /data/*.json during dev and copy into dist/data on build,
 * avoiding duplication of the ~32 MB linguistic dataset inside v2-prototype/.
 */
function serveParentDataPlugin(): Plugin {
  return {
    name: 'serve-parent-data',
    configureServer(server) {
      server.middlewares.use('/data', (req, res, next) => {
        const cleanPath = (req.url || '').split('?')[0].replace(/^\/+/, '')
        if (!cleanPath.endsWith('.json') || cleanPath.includes('..')) {
          return next()
        }
        const filePath = path.join(ROOT_DATA_DIR, cleanPath)
        if (!fs.existsSync(filePath)) {
          return next()
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache')
        fs.createReadStream(filePath).pipe(res)
      })
    },
    writeBundle(options) {
      const outDir = options.dir || path.resolve(__dirname, 'dist')
      const targetDir = path.join(outDir, 'data')
      fs.mkdirSync(targetDir, { recursive: true })
      for (const fname of DATA_FILES) {
        const src = path.join(ROOT_DATA_DIR, fname)
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(targetDir, fname))
        }
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), serveParentDataPlugin()],
  server: {
    port: 5174,
    fs: {
      allow: ['..'],
    },
  },
})
