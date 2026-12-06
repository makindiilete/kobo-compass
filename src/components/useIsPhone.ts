import { useSyncExternalStore } from 'react'

/** The width where the sidebar gives way to the bottom tabs (see index.css). */
const PHONE = '(max-width: 900px)'

/** True on a phone-width screen: tables become stacked lists and card headers wrap. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches)
}

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
