import { execFile } from 'node:child_process'
import type { Connect, Plugin } from 'vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function readSystemPrinters(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile('lpstat', ['-p'], { timeout: 4000 }, (error, stdout) => {
      if (error || !stdout) {
        resolve([])
        return
      }
      const names: string[] = []
      for (const line of String(stdout).split('\n')) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('printer ')) continue
        const name = trimmed.split(/\s+/)[1]
        if (name) names.push(name)
      }
      resolve(names)
    })
  })
}

function attachPrinterApi(middlewares: Connect.Server) {
  middlewares.use((req, res, next) => {
    if (req.url?.split('?')[0] !== '/api/printers') {
      next()
      return
    }
    readSystemPrinters()
      .then((printers) => {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ printers }))
      })
      .catch(() => {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ printers: [] }))
      })
  })
}

function printerApi(): Plugin {
  return {
    name: 'mentura-printers',
    configureServer(server) {
      attachPrinterApi(server.middlewares)
    },
    configurePreviewServer(server) {
      attachPrinterApi(server.middlewares)
    },
  }
}

export default defineConfig({
  plugins: [react(), printerApi()],
  server: {
    host: '127.0.0.1',
    port: 5175,
  },
  preview: {
    host: '127.0.0.1',
    port: 5175,
  },
})
