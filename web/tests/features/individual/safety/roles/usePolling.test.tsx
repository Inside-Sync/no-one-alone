import { act, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { CareApiError } from '@/features/individual/safety/shared/http'
import { Poller, usePolling, type PollRun } from '@/features/individual/safety/shared/usePolling'

const INTERVAL = 5_000

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

/** A run that resolves only when told to, recording its signals. */
function controlledRun() {
  const signals: AbortSignal[] = []
  const pending: Array<{ resolve: () => void; reject: (e: unknown) => void }> = []
  const run = vi.fn<PollRun>((signal) => {
    signals.push(signal)
    return new Promise<void>((resolve, reject) => { pending.push({ resolve, reject }) })
  })
  return { run, signals, pending }
}

const flush = () => act(async () => { await Promise.resolve() })

describe('Poller', () => {
  test('runs at once, then once per interval after each run ends, never two at once', async () => {
    const { run, pending } = controlledRun()
    const p = new Poller({ run, intervalMs: INTERVAL, now: () => 1_000 })
    p.start()
    expect(run).toHaveBeenCalledTimes(1)
    p.refresh()
    await vi.advanceTimersByTimeAsync(INTERVAL * 3)
    expect(run).toHaveBeenCalledTimes(1) // still in flight: no second run
    pending[0].resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(p.getState()).toMatchObject({ lastOkAt: 1_000, failing: false, error: null })
    await vi.advanceTimersByTimeAsync(INTERVAL - 1)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(2)
    p.stop()
  })

  test('hidden: aborts the run in flight and does not run; shown: runs at once', async () => {
    const { run, signals, pending } = controlledRun()
    const p = new Poller({ run, intervalMs: INTERVAL })
    p.start()
    p.setVisible(false)
    expect(signals[0].aborted).toBe(true)
    pending[0].reject(new CareApiError('aborted'))
    await vi.advanceTimersByTimeAsync(INTERVAL * 4)
    expect(run).toHaveBeenCalledTimes(1)
    expect(p.getState().failing).toBe(false)
    p.setVisible(true)
    expect(run).toHaveBeenCalledTimes(2)
    p.stop()
    expect(signals[1].aborted).toBe(true)
  })

  test('start while hidden waits for the page to be shown', async () => {
    const { run } = controlledRun()
    const p = new Poller({ run, intervalMs: INTERVAL })
    p.start(false)
    await vi.advanceTimersByTimeAsync(INTERVAL * 2)
    expect(run).not.toHaveBeenCalled()
    p.setVisible(true)
    expect(run).toHaveBeenCalledTimes(1)
    p.stop()
  })

  test('a failure keeps the last good time, reports it, and polling goes on', async () => {
    let n = 0
    const now = vi.fn(() => 42)
    const onError = vi.fn()
    const p = new Poller({
      run: async () => { n += 1; if (n === 2) throw new CareApiError('network') },
      intervalMs: INTERVAL,
      now,
      onError,
    })
    p.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(p.getState()).toMatchObject({ lastOkAt: 42, failing: false })
    now.mockReturnValue(99)
    await vi.advanceTimersByTimeAsync(INTERVAL)
    expect(p.getState()).toMatchObject({ lastOkAt: 42, failing: true, stopped: false })
    expect(p.getState().error?.kind).toBe('network')
    expect(onError).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(INTERVAL)
    expect(n).toBe(3)
    expect(p.getState()).toMatchObject({ lastOkAt: 99, failing: false, error: null })
    p.stop()
  })

  test('unauthorized and forbidden stop the polling', async () => {
    for (const kind of ['unauthorized', 'forbidden'] as const) {
      const run = vi.fn(async () => { throw new CareApiError(kind, 403) })
      const onError = vi.fn()
      const p = new Poller({ run, intervalMs: INTERVAL, onError })
      p.start()
      await vi.advanceTimersByTimeAsync(INTERVAL * 3)
      expect(run).toHaveBeenCalledTimes(1)
      expect(p.getState()).toMatchObject({ stopped: true, failing: true })
      expect(onError).toHaveBeenCalledWith(expect.objectContaining({ kind }))
      p.refresh()
      p.start()
      expect(run).toHaveBeenCalledTimes(1)
    }
  })
})

function Probe({ run }: { run: PollRun }) {
  const s = usePolling(run, INTERVAL)
  return <p>{s.lastOkAt === null ? 'never' : 'ok'}{s.failing ? ' failing' : ''}</p>
}

describe('usePolling', () => {
  test('polls while mounted, stops while the document is hidden, and stops on unmount', async () => {
    const run = vi.fn(async () => {})
    const view = render(<Probe run={run} />)
    await flush()
    expect(screen.getByText('ok')).toBeInTheDocument()
    expect(run).toHaveBeenCalledTimes(1)

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await vi.advanceTimersByTimeAsync(INTERVAL * 3)
    expect(run).toHaveBeenCalledTimes(1)
    visibility.mockReturnValue('visible')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(run).toHaveBeenCalledTimes(2)
    visibility.mockRestore()

    view.unmount()
    await vi.advanceTimersByTimeAsync(INTERVAL * 3)
    expect(run).toHaveBeenCalledTimes(2)
  })

  test('uses the latest run function', async () => {
    const first = vi.fn(async () => {})
    const second = vi.fn(async () => {})
    const view = render(<Probe run={first} />)
    await flush()
    view.rerender(<Probe run={second} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(INTERVAL) })
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
    view.unmount()
  })
})
