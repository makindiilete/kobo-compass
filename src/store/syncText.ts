import type { SyncStatus } from './StoreContext'

/** How each sync status reads in the sidebar and on Settings. */
export const SYNC_TEXT: Record<SyncStatus, { text: string; status: 'success' | 'processing' | 'warning' | 'error' | 'default' }> = {
  off: { text: 'Only on this device', status: 'default' },
  loading: { text: 'Loading from your Gist…', status: 'processing' },
  saved: { text: 'Synced · phone and laptop', status: 'success' },
  saving: { text: 'Saving…', status: 'processing' },
  unsaved: { text: 'Saving shortly…', status: 'processing' },
  conflict: { text: 'Changed on another device', status: 'warning' },
  error: { text: "Couldn't sync", status: 'error' },
}
