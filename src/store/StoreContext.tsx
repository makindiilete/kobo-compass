import { App } from 'antd'
import { createContext, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import { derive, type Derived } from '../engine/derive'
import { sampleState } from '../engine/sample'
import type { State } from '../engine/types'
import { createGist, gistUpdatedAt, readGist, writeGist, type Remote } from './gist'
import { loadState, loadSync, loadWhatIf, saveState, saveSync, saveWhatIf, type SyncSettings } from './local'
import { apply, historyReducer, type Action } from './reducer'
import { isPlanAction, pageEdit, type WhatIfStep } from './whatIf'

export type SyncStatus = 'off' | 'loading' | 'saved' | 'saving' | 'unsaved' | 'conflict' | 'error'

export interface Store {
  /** What the menus show: your plan, or your plan plus the what-if trial while one is on. */
  state: State
  derived: Derived
  dispatch: (action: Action) => void
  canUndo: boolean
  /** Your saved plan, whatever the trial says; used to show what a trial changes. */
  real: { state: State; derived: Derived }
  whatIf: WhatIf
  /** True until real data is loaded: the app shows the fictional sample plan. */
  isSample: boolean
  sync: { status: SyncStatus; message?: string; settings?: SyncSettings; remote?: Remote }
  connect(token: string, gistId: string | undefined): Promise<void>
  disconnect(): void
  syncNow(): Promise<void>
  resolveConflict(keep: 'mine' | 'theirs'): Promise<void>
}

/** A trial of plan changes, kept in this browser only and never synced until applied. */
export interface WhatIf {
  /** The trial's changes, or null when no trial is on. */
  steps: WhatIfStep[] | null
  start(): void
  add(step: WhatIfStep): void
  remove(id: string): void
  /** Turn the trial into one real change (one undo step) and end it. */
  apply(): void
  discard(): void
}

export const StoreContext = createContext<Store | null>(null)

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
  // The state last saved or loaded: an effect run for that same state does nothing.
  const savedRef = useRef<State>(history.state)
  const state = history.state

  // Every figure is worked out again when the state changes, and once a minute.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), TICK_MS)
    return () => clearInterval(id)
  }, [])
  const derived = useMemo(() => derive(state, now), [state, now])
  const { message: toast } = App.useApp()

  // The what-if trial: your plan plus its changes, worked out the same way. Saving and sync below use only `state`.
  const [steps, setSteps] = useState<WhatIfStep[] | null>(() => loadWhatIf<WhatIfStep[]>() ?? null)
  useEffect(() => {
    saveWhatIf(steps ?? undefined)
  }, [steps])
  const trialState = useMemo(
    () => (steps ? { ...steps.flatMap((s) => s.actions).reduce<State>((s, a) => apply(s, a), state), changes: state.changes } : state),
    [steps, state],
  )
  const trialDerived = useMemo(() => (steps ? derive(trialState, now) : derived), [steps, trialState, now, derived])

  const dispatch = useCallback((action: Action) => {
    if (action.type === 'load') savedRef.current = action.state
    dispatchRaw(action)
  }, [])

  // While a trial is on, page edits go into it; real money waits until the trial ends.
  const shownDispatch = useCallback(
    (action: Action) => {
      if (!steps) return dispatch(action)
      if (action.type === 'undo') {
        setSteps((prev) => (prev ? prev.slice(0, -1) : prev))
      } else if (isPlanAction(action)) {
        setSteps((prev) => {
          if (!prev) return prev
          const cur = prev.flatMap((s) => s.actions).reduce<State>((s, a) => apply(s, a), state)
          return [...prev, pageEdit(action, cur)]
        })
      } else {
        void toast.warning('Leave what-if (Apply or Discard) to log real money.')
      }
    },
    [steps, dispatch, state, toast],
  )

  const whatIf: WhatIf = {
    steps,
    start: () => setSteps((s) => s ?? []),
    add: (step) => setSteps((s) => [...(s ?? []), step]),
    remove: (id) => setSteps((s) => s && s.filter((x) => x.id !== id)),
    apply: () => {
      if (steps?.length) {
        dispatch({ type: 'applyWhatIf', actions: steps.flatMap((s) => s.actions), summary: steps.map((s) => s.label).join('; ') })
        void toast.success('Applied to your plan. Every figure has been recalculated.')
      }
      setSteps(null)
    },
    discard: () => setSteps(null),
  }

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

  // On start, fetch the shared copy — or in local dev, auto-load gitignored seed.local.json if present.
  useEffect(() => {
    const s = loadSync()
    if (s) {
      void pull(s)
      return
    }
    if (import.meta.env.DEV && !local) {
      fetch(`${import.meta.env.BASE_URL}__local-seed`)
        .then((res) => (res.ok ? (res.json() as Promise<State>) : undefined))
        .then((seed) => {
          if (seed && seed.version === 1 && Array.isArray(seed.flows)) {
            dispatch({ type: 'load', state: seed })
            setIsSample(false)
          }
        })
        .catch(() => {})
    }
  }, [pull, local, dispatch])

  // Every edit is saved in this browser at once, and to the Gist shortly after.
  useEffect(() => {
    if (state === savedRef.current) return
    savedRef.current = state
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
    state: trialState,
    derived: trialDerived,
    dispatch: shownDispatch,
    canUndo: steps ? steps.length > 0 : history.past.length > 0,
    real: { state, derived },
    whatIf,
    isSample,
    sync: { status, message, settings, remote },
    connect,
    disconnect,
    syncNow,
    resolveConflict,
  }
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}
