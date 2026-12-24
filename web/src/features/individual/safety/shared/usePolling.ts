/**
 * Polling for the hospital view (and any later live list in the Safety calls tab).
 *
 * - Runs `run` at once, then `intervalMs` after each run ends, while the browser tab is visible.
 * - Hidden tab: no runs, and the run in flight is aborted; shown again: one run at once.
 * - Never two runs at once: `refresh()` during a run does nothing.
 * - A failed run keeps polling and marks the state failing since `lastOkAt`; `onError` hears about it.
 * - `unauthorized` and `forbidden` stop the polling (the session or the membership is gone; asking again cannot help).
 * - Times come from `wallNow` (real data happens now, not in the demo story).
 */

import { useEffect, useState, useSyncExternalStore } from 'react'
import { wallNow } from '@/lib/clock'
import { CareApiError, isCareApiError } from './http'

export interface PollState {
  /** Wall-clock time of the last run that succeeded, or null before the first. */
  readonly lastOkAt: number | null
  /** True while the latest run failed: what is shown is from `lastOkAt`. */
  readonly failing: boolean
  /** The latest failure (cleared by the next success). */
  readonly error: CareApiError | null
  /** True after `unauthorized` or `forbidden`: no more runs. */
  readonly stopped: boolean
}

export type PollRun = (signal: AbortSignal) => Promise<void>

export interface PollerDeps {
  readonly run: PollRun
  readonly intervalMs: number
  readonly onError?: (error: CareApiError) => void
  readonly now?: () => number
}

const INITIAL: PollState = { lastOkAt: null, failing: false, error: null, stopped: false }

const isTerminal = (e: CareApiError): boolean => e.kind === 'unauthorized' || e.kind === 'forbidden'

/** The polling loop without React (the hook below wraps it; tests drive it directly). */
export class Poller {
  private state: PollState = INITIAL
  private readonly listeners = new Set<() => void>()
  private deps: PollerDeps
  private running = false
  private visible = true
  private timer: ReturnType<typeof setTimeout> | undefined
  private inFlight: AbortController | null = null

  constructor(deps: PollerDeps) {
    this.deps = deps
  }

  /** Swaps the run function and handlers; the next run uses them. */
  update(deps: PollerDeps): void {
    this.deps = deps
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  getState = (): PollState => this.state

  start(visible = true): void {
    if (this.running || this.state.stopped) return
    this.running = true
    this.visible = visible
    if (visible) void this.tick()
  }

  stop(): void {
    this.running = false
    this.halt()
  }

  /** The browser tab was shown or hidden. */
  setVisible(visible: boolean): void {
    if (visible === this.visible) return
    this.visible = visible
    if (!visible) { this.halt(); return }
    if (this.running) void this.tick()
  }

  /** Run now (a retry button, a changed section). Does nothing while a run is in flight or while hidden. */
  refresh(): void {
    if (this.running && this.visible) void this.tick()
  }

  private halt(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.inFlight?.abort()
    this.inFlight = null
  }

  private async tick(): Promise<void> {
    if (!this.running || !this.visible || this.inFlight) return
    clearTimeout(this.timer)
    this.timer = undefined
    const ctrl = new AbortController()
    this.inFlight = ctrl
    try {
      await this.deps.run(ctrl.signal)
      if (this.running && !ctrl.signal.aborted) this.set({ lastOkAt: (this.deps.now ?? wallNow)(), failing: false, error: null })
    } catch (e) {
      if (this.running && !ctrl.signal.aborted) this.fail(e)
    } finally {
      if (this.inFlight === ctrl) this.inFlight = null
      this.schedule()
    }
  }

  private fail(e: unknown): void {
    const error = isCareApiError(e) ? e : new CareApiError('badResponse')
    if (error.kind === 'aborted') return
    if (isTerminal(error)) {
      this.running = false
      this.halt()
      this.set({ failing: true, error, stopped: true })
    } else {
      this.set({ failing: true, error })
    }
    this.deps.onError?.(error)
  }

  private schedule(): void {
    if (!this.running || !this.visible || this.timer !== undefined || this.inFlight) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.tick()
    }, this.deps.intervalMs)
  }

  private set(patch: Partial<PollState>): void {
    this.state = { ...this.state, ...patch }
    for (const fn of this.listeners) fn()
  }
}

const pageVisible = (): boolean => typeof document === 'undefined' || document.visibilityState !== 'hidden'

export interface PollingOptions {
  /** Called once per failed run (not for aborted runs), after the state is updated. */
  readonly onError?: (error: CareApiError) => void
}

/**
 * Runs `run(signal)` every `intervalMs` while the page is visible (see the file comment). `run` may change between
 * renders; the latest one is used for the next run. Returns the poll state and `refresh()`.
 */
export function usePolling(run: PollRun, intervalMs: number, options: PollingOptions = {}): PollState & { readonly refresh: () => void } {
  const [poller] = useState(() => new Poller({ run, intervalMs, onError: options.onError }))
  // After each render, the next run uses this render's function and handlers (no ref read during render).
  useEffect(() => {
    poller.update({ run, intervalMs, onError: options.onError })
  })

  useEffect(() => {
    poller.start(pageVisible())
    const handleVisibility = () => poller.setVisible(pageVisible())
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      poller.stop()
    }
  }, [poller])

  const state = useSyncExternalStore(poller.subscribe, poller.getState, poller.getState)
  return { ...state, refresh: () => poller.refresh() }
}
