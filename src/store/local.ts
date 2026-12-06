import type { State } from '../engine/types'

/**
 * The copy kept in this browser, so the app opens instantly and works offline.
 * The Gist is the shared copy; this is only a cache plus the sync settings.
 */

const STATE_KEY = 'kobo-compass/state'
const SYNC_KEY = 'kobo-compass/sync'

export interface SyncSettings {
  /** A classic GitHub token with only the `gist` scope. Kept in this browser only. */
  token: string
  gistId: string
  /** The Gist's `updated_at` when this browser last saved or loaded it. */
  syncedAt?: string
}

export function loadState(): State | undefined {
  const raw = localStorage.getItem(STATE_KEY)
  if (!raw) return undefined
  try {
    const parsed = JSON.parse(raw) as State
    return parsed.version === 1 ? parsed : undefined
  } catch {
    return undefined
  }
}

export function saveState(state: State): void {
  localStorage.setItem(STATE_KEY, JSON.stringify(state))
}

export function loadSync(): SyncSettings | undefined {
  const raw = localStorage.getItem(SYNC_KEY)
  if (!raw) return undefined
  try {
    return JSON.parse(raw) as SyncSettings
  } catch {
    return undefined
  }
}

export function saveSync(sync: SyncSettings | undefined): void {
  if (sync) localStorage.setItem(SYNC_KEY, JSON.stringify(sync))
  else localStorage.removeItem(SYNC_KEY)
}
