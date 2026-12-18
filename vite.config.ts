import react from '@vitejs/plugin-react'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

/**
 * Dev-only middleware that serves the gitignored `seed.local.json` when running `npm run dev`,
 * so localhost shows your real local plan without touching your live Gist.
 * Never runs during `vite build` or `vite preview` (so production & E2E never include personal data).
 */
function localSeedPlugin(): Plugin {
  const seedPath = resolve(process.cwd(), 'seed.local.json')
  return {
    name: 'kobo-compass-local-seed',
    configureServer(server) {
      server.middlewares.use('/kobo-compass/__local-seed', (_req, res) => {
        if (!existsSync(seedPath)) {
          res.statusCode = 404
          res.end()
          return
        }
        res.setHeader('Content-Type', 'application/json')
        res.end(readFileSync(seedPath, 'utf8'))
      })
    },
  }
}

// Served from https://makindiilete.github.io/kobo-compass/
export default defineConfig({
  base: '/kobo-compass/',
  plugins: [react(), localSeedPlugin()],
})
