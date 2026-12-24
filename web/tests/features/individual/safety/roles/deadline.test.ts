import { vi } from 'vitest'
import { createSafetyApi } from '@/features/individual/safety/api'
import { REQUEST_TIMEOUT_MS } from '@/features/individual/safety/shared/deadline'
import { request } from '@/features/individual/safety/shared/http'

/** A connection that never answers and ignores its signal. */
const stalled = () => new Promise<Response>(() => {})

describe('request time limit', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  test('a stalled care call becomes a network error', async () => {
    const result = expect(request('/b', '/p', { token: 't', parse: (b) => b, fetchImpl: stalled })).rejects.toMatchObject({ kind: 'network' })
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    await result
  })
  test('a stalled family poll becomes a network error', async () => {
    const result = expect(createSafetyApi('/b', stalled).watching('t')).rejects.toMatchObject({ kind: 'network' })
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    await result
  })
  test('the caller can still abort, and no timer is left behind', async () => {
    const ctrl = new AbortController()
    const fetchImpl = (_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('stop', 'AbortError')))
    })
    const result = expect(request('/b', '/p', { parse: (b) => b, signal: ctrl.signal, fetchImpl })).rejects.toMatchObject({ kind: 'aborted' })
    ctrl.abort()
    await result
    expect(vi.getTimerCount()).toBe(0)
  })
})
