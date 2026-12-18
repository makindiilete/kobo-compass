/**
 * Pulls your latest private Gist into the gitignored `seed.local.json` so `npm run dev`
 * mirrors your live deployed plan locally (read-only: local edits never write back to Gist).
 *
 * Usage:
 *   GIST_TOKEN=ghp_... GIST_ID=... npm run pull-local
 * (or place GIST_TOKEN and GIST_ID in a gitignored `.env.local` file)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readGist } from '../src/store/gist'

function loadEnvLocal() {
  const envPath = resolve(process.cwd(), '.env.local')
  if (!existsSync(envPath)) return
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq < 1) continue
    const k = trimmed.slice(0, eq).trim()
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
    if (!process.env[k]) process.env[k] = v
  }
}

async function main() {
  loadEnvLocal()
  const token = process.env.GIST_TOKEN
  const gistId = process.env.GIST_ID
  if (!token || !gistId) {
    console.error('Set GIST_TOKEN and GIST_ID (in your shell or gitignored .env.local) first.')
    process.exit(1)
  }
  const { state } = await readGist(token, gistId)
  writeFileSync(resolve(process.cwd(), 'seed.local.json'), JSON.stringify(state, null, 2))
  console.log('Updated seed.local.json (ready for npm run dev).')
}

main().catch((err: Error) => {
  console.error(err.message)
  process.exit(1)
})
