import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import { derive, type Derived } from '../engine/derive'
import { sampleState } from '../engine/sample'
import type { State } from '../engine/types'
import { createGist, gistUpdatedAt, readGist, writeGist, type Remote } from './gist'
import { loadState, loadSync, saveState, saveSync, type SyncSettings } from './local'
import { historyReducer, type Action } from './reducer'

export type SyncStatus = 'off' | 'loading' | 'saved' | 'saving' | 'unsaved' | 'conflict' | 'error'

interface Store {
  state: State
  derived: Derived
  dispatch: (action: Action) => void
  canUndo: boolean
  /** True until real data is loaded: the app shows the fictional sample plan. */
  isSample: boolean
  sync: { status: SyncStatus; message?: string; settings?: SyncSettings; remote?: Remote }
  connect(token: string, gistId: string | undefined): Promise<void>
  disconnect(): void
  syncNow(): Promise<void>
  resolveConflict(keep: 'mine' | 'theirs'): Promise<void>
}

const StoreContext = createContext<Store | null>(null)

const DIRTY_KEY = 'kobo-compass/dirty'
const PUSH_DELAY_MS = 1500
const TICK_MS = 60_000

export function StoreProvider({ children }: { children: ReactNode }) {
  const local = useMemo(() => loadState(), [])
  const [history, dispatchRaw] = useReducer(historyReducer, undefined, () => ({ state: local ?? sampleState(), past: [] }))
  const [isSample, setIsSample] = useState(!local)
  const [now, setNow] = useState(() => new Date())
  const [settings, setSettings] = useState<SyncSettings | undefined>(() => loadSync())
  const [status, setStatus] = useState<SyncStatus>(() => (loadSync() ? 'loading' : 'off'))
  const [message, setMessage] = useState<string>()
  const [remote, setRemote] = useState<Remote>()
  const fromRemote = useRef(true)
  const state = history.state

  // Every figure is worked out again when the state changes, and once a minute.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), TICK_MS)
    return () => clearInterval(id)
  }, [])
  const derived = useMemo(() => derive(state, now), [state, now])

  const dispatch = useCallback((action: Action) => {
    fromRemote.current = action.type === 'load'
    dispatchRaw(action)
  }, [])

  const push = useCallback(async (s: SyncSettings, current: State) => {
    setStatus('saving')
    try {
      const remoteAt = await gistUpdatedAt(s.token, s.gistId)
      if (s.syncedAt && remoteAt !== s.syncedAt) {
        // Someone (another device) saved since we last synced: let the user choose.
        setRemote(await readGist(s.token, s.gistId))
        setStatus('conflict')
        return
      }
      const updatedAt = await writeGist(s.token, s.gistId, current)
      const next = { ...s, syncedAt: updatedAt }
      saveSync(next)
      setSettings(next)
      localStorage.removeItem(DIRTY_KEY)
      setStatus('saved')
      setMessage(undefined)
    } catch (e) {
      setStatus('error')
      setMessage((e as Error).message)
    }
  }, [])

  const pull = useCallback(
    async (s: SyncSettings) => {
      setStatus('loading')
      try {
        const r = await readGist(s.token, s.gistId)
        if (localStorage.getItem(DIRTY_KEY) && s.syncedAt && r.updatedAt !== s.syncedAt) {
          setRemote(r)
          setStatus('conflict')
          return
        }
        if (localStorage.getItem(DIRTY_KEY) && r.updatedAt === s.syncedAt) {
          await push(s, loadState() ?? r.state)
          return
        }
        dispatch({ type: 'load', state: r.state })
        saveState(r.state)
        const next = { ...s, syncedAt: r.updatedAt }
        saveSync(next)
        setSettings(next)
        setIsSample(false)
        setStatus('saved')
        setMessage(undefined)
      } catch (e) {
        setStatus('error')
        setMessage((e as Error).message)
      }
    },
    [dispatch, push],
  )

  // On start, fetch the shared copy.
  useEffect(() => {
    const s = loadSync()
    if (s) void pull(s)
  }, [pull])

  // Every edit is saved in this browser at once, and to the Gist shortly after.
  useEffect(() => {
    if (fromRemote.current) {
      fromRemote.current = false
      return
    }
    saveState(state)
    setIsSample(false)
    localStorage.setItem(DIRTY_KEY, '1')
    if (!settings) return
    setStatus('unsaved')
    const id = setTimeout(() => void push(settings, state), PUSH_DELAY_MS)
    return () => clearTimeout(id)
    // settings changes on every save (syncedAt); only state edits should push
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  const connect = useCallback(
    async (token: string, gistId: string | undefined) => {
      if (gistId) {
        const s = { token, gistId }
        saveSync(s)
        setSettings(s)
        localStorage.removeItem(DIRTY_KEY)
        await pull(s)
        return
      }
      setStatus('saving')
      const created = await createGist(token, state)
      const s = { token, gistId: created.id, syncedAt: created.updatedAt }
      saveSync(s)
      setSettings(s)
      localStorage.removeItem(DIRTY_KEY)
      setStatus('saved')
    },
    [pull, state],
  )

  const disconnect = useCallback(() => {
    saveSync(undefined)
    setSettings(undefined)
    setStatus('off')
    setMessage(undefined)
  }, [])

  const syncNow = useCallback(async () => {
    if (!settings) return
    if (localStorage.getItem(DIRTY_KEY)) await push(settings, state)
    else await pull(settings)
  }, [settings, push, pull, state])

  const resolveConflict = useCallback(
    async (keep: 'mine' | 'theirs') => {
      if (!settings || !remote) return
      if (keep === 'theirs') {
        localStorage.removeItem(DIRTY_KEY)
        dispatch({ type: 'load', state: remote.state })
        saveState(remote.state)
        const next = { ...settings, syncedAt: remote.updatedAt }
        saveSync(next)
        setSettings(next)
        setStatus('saved')
      } else {
        await push({ ...settings, syncedAt: remote.updatedAt }, state)
      }
      setRemote(undefined)
    },
    [settings, remote, dispatch, push, state],
  )

  const value: Store = {
    state,
    derived,
    dispatch,
    canUndo: history.past.length > 0,
    isSample,
    sync: { status, message, settings, remote },
    connect,
    disconnect,
    syncNow,
    resolveConflict,
  }
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore must be used inside <StoreProvider>')
  return store
}

export function useDerived(): Derived {
  return useStore().derived
}
