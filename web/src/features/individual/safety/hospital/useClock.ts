/**
 * One shared one-second tick for the waiting times of the hospital view. Only the small components that show a time
 * subscribe, so the board itself does not re-render every second. Real wall time (`wallNow`), never the demo clock.
 */

import { useSyncExternalStore } from 'react'
import { wallNow } from '@/lib/clock'

/** How often "Đã chờ 45 giây" moves on. */
export const CLOCK_TICK_MS = 1_000

const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | undefined
let current = wallNow()

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  if (timer === undefined) {
    current = wallNow()
    timer = setInterval(() => {
      current = wallNow()
      for (const l of listeners) l()
    }, CLOCK_TICK_MS)
  }
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0) {
      clearInterval(timer)
      timer = undefined
    }
  }
}

/** With no tick running (first render), a value older than one tick is renewed; within a tick it stays the same. */
const read = (): number => {
  if (timer === undefined) {
    const now = wallNow()
    if (now - current >= CLOCK_TICK_MS) current = now
  }
  return current
}

/** The wall clock, moved on once a second while a subscriber is on screen. */
export function useWallClock(): number {
  return useSyncExternalStore(subscribe, read, read)
}
