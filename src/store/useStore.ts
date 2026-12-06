import { useContext } from 'react'
import type { Derived } from '../engine/derive'
import { StoreContext, type Store } from './StoreContext'

export function useStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore must be used inside <StoreProvider>')
  return store
}

export function useDerived(): Derived {
  return useStore().derived
}
