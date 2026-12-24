import { vi } from 'vitest'
import { SafetyApiError, type SafetyApi } from '@/features/individual/safety/api'
import type { HelperAnswerResult, WatchedIncident } from '@/features/individual/safety/types'
import { POLL_INTERVAL_MS, SafetyWatch } from '@/features/individual/safety/watchStore'
import { incident, NOW } from './fixtures'

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function setup() {
  const polls: { d: ReturnType<typeof deferred<WatchedIncident[]>>; signal?: AbortSignal }[] = []
  const answers: ReturnType<typeof deferred<HelperAnswerResult>>[] = []
  const api: SafetyApi = {
    login: vi.fn(),
    watching: vi.fn((_t: string, signal?: AbortSignal) => { const d = deferred<WatchedIncident[]>(); polls.push({ d, signal }); return d.promise }),
    answer: vi.fn(() => { const d = deferred<HelperAnswerResult>(); answers.push(d); return d.promise }),
    requestHospital: vi.fn(),
    cancelHospital: vi.fn(),
    emergencyCalled: vi.fn(),
  }
  let now = NOW
  const onUnauthorized = vi.fn()
  const watch = new SafetyWatch({ api, token: 'tok', now: () => now, onUnauthorized })
  return { api, polls, answers, watch, onUnauthorized, tick: (ms: number) => { now += ms } }
}

const flush = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

test('polls at start, then every 5 s; never two at once', async () => {
  const { polls, watch } = setup()
  watch.start()
  expect(polls).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3)
  expect(polls).toHaveLength(1) // the first is still in flight
  watch.refresh()
  expect(polls).toHaveLength(1)
  polls[0].d.resolve([incident()])
  await flush()
  expect(watch.getSnapshot().incidents).toHaveLength(1)
  expect(watch.getSnapshot().lastCheckedAt).toBe(NOW)
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
  expect(polls).toHaveLength(2)
  watch.stop()
})

test('hidden: aborts the request and stops; visible again: polls at once', async () => {
  const { polls, watch } = setup()
  watch.start()
  watch.setVisible(false)
  expect(polls[0].signal?.aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 4)
  expect(polls).toHaveLength(1)
  watch.setVisible(true)
  expect(polls).toHaveLength(2)
  watch.stop()
  expect(polls[1].signal?.aborted).toBe(true)
})

test('starting hidden does not poll until shown', async () => {
  const { polls, watch } = setup()
  watch.start(false)
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2)
  expect(polls).toHaveLength(0)
  watch.setVisible(true)
  expect(polls).toHaveLength(1)
  watch.stop()
})

test('a failed poll keeps the data, marks it stale since the last good check, and keeps retrying', async () => {
  const { polls, watch, tick } = setup()
  watch.start()
  polls[0].d.resolve([incident()])
  await flush()
  tick(POLL_INTERVAL_MS)
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
  polls[1].d.reject(new SafetyApiError('network'))
  await flush()
  const s = watch.getSnapshot()
  expect(s.stale).toBe(true)
  expect(s.lastCheckedAt).toBe(NOW)
  expect(s.incidents).toHaveLength(1)
  expect(s.announcement?.text).toBe('Mất kết nối với InsideSync. Đang thử lại.')
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
  expect(polls).toHaveLength(3)
  polls[2].d.resolve([incident()])
  await flush()
  expect(watch.getSnapshot().stale).toBe(false)
  watch.stop()
})

test('a late poll does not overwrite a newer confirmed answer', async () => {
  const { polls, answers, watch } = setup()
  watch.start()
  polls[0].d.resolve([incident()])
  await flush()
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) // poll 2 leaves before the answer
  void watch.answer('inc-1', 'ON_MY_WAY')
  expect(watch.getSnapshot().answers['inc-1']).toEqual({ sending: 'ON_MY_WAY' })
  answers[0].resolve({ incidentId: 'inc-1', status: 'ACKNOWLEDGED', closeReason: null, myResponse: 'ON_MY_WAY' })
  await flush()
  expect(watch.getSnapshot().incidents[0]).toMatchObject({ status: 'ACKNOWLEDGED', myResponse: 'ON_MY_WAY' })
  polls[1].d.resolve([incident()]) // old view: ALERTED, NONE
  await flush()
  expect(watch.getSnapshot().incidents[0]).toMatchObject({ status: 'ACKNOWLEDGED', myResponse: 'ON_MY_WAY' })
  // A poll that left after the answer is the server's word.
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
  polls[2].d.resolve([incident({ status: 'ON_SCENE', myResponse: 'ON_MY_WAY' })])
  await flush()
  expect(watch.getSnapshot().incidents[0]).toMatchObject({ status: 'ON_SCENE' })
  watch.stop()
})

test('nothing shows as sent before the server confirms; a failure can be retried', async () => {
  const { polls, answers, watch } = setup()
  watch.start()
  polls[0].d.resolve([incident()])
  await flush()
  void watch.answer('inc-1', 'ARRIVED')
  void watch.answer('inc-1', 'CANNOT') // ignored while sending
  expect(answers).toHaveLength(1)
  expect(watch.getSnapshot().incidents[0].myResponse).toBe('NONE')
  answers[0].reject(new SafetyApiError('server', 500))
  await flush()
  expect(watch.getSnapshot().answers['inc-1']).toEqual({ failed: 'ARRIVED' })
  expect(watch.getSnapshot().incidents[0].myResponse).toBe('NONE')
  void watch.answer('inc-1', 'ARRIVED')
  expect(answers).toHaveLength(2)
  watch.stop()
})

test('RESOLVED confirmed as closed: a closed card that says this helper closed it, and a late poll cannot bring it back', async () => {
  const { polls, answers, watch } = setup()
  watch.start()
  polls[0].d.resolve([incident()])
  await flush()
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
  void watch.answer('inc-1', 'RESOLVED')
  answers[0].resolve({ incidentId: 'inc-1', status: 'CLOSED', closeReason: 'HELPER_RESOLVED', myResponse: 'RESOLVED' })
  await flush()
  let s = watch.getSnapshot()
  expect(s.incidents).toHaveLength(0)
  expect(s.closed).toHaveLength(1)
  expect(s.closed[0]).toMatchObject({ byMe: true, closedAt: NOW })
  polls[1].d.resolve([incident()])
  await flush()
  s = watch.getSnapshot()
  expect(s.incidents).toHaveLength(0)
  expect(s.closed).toHaveLength(1)
  watch.dismiss('inc-1')
  expect(watch.getSnapshot().closed).toHaveLength(0)
  watch.stop()
})

test('RESOLVED that leaves the alert open says so', async () => {
  const { polls, answers, watch } = setup()
  watch.start()
  polls[0].d.resolve([incident()])
  await flush()
  void watch.answer('inc-1', 'RESOLVED')
  answers[0].resolve({ incidentId: 'inc-1', status: 'ALERTED', closeReason: null, myResponse: 'RESOLVED' })
  await flush()
  expect(watch.getSnapshot().answers['inc-1']).toEqual({ stillOpen: true })
  expect(watch.getSnapshot().incidents).toHaveLength(1)
  watch.stop()
})

test('an incident that disappears becomes a closed card once, without a guessed reason', async () => {
  const { polls, watch } = setup()
  watch.start()
  polls[0].d.resolve([incident(), incident({ incidentId: 'inc-2', wearerDisplayName: 'Ông Minh' })])
  await flush()
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
  polls[1].d.resolve([incident()])
  await flush()
  let s = watch.getSnapshot()
  expect(s.closed.map((c) => [c.incident.incidentId, c.byMe])).toEqual([['inc-2', false]])
  expect(s.announcement?.text).toBe('Cảnh báo của Ông Minh đã đóng.')
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
  polls[2].d.resolve([incident()])
  await flush()
  s = watch.getSnapshot()
  expect(s.closed).toHaveLength(1)
  watch.stop()
})

test('newest first, and a new alert is announced', async () => {
  const { polls, watch } = setup()
  watch.start()
  polls[0].d.resolve([
    incident({ incidentId: 'old', alertedAt: '2026-12-23T10:00:00Z' }),
    incident({ incidentId: 'new', alertedAt: '2026-12-23T14:00:00Z', wearerDisplayName: null, outcome: 'NO_ANSWER' }),
  ])
  await flush()
  const s = watch.getSnapshot()
  expect(s.incidents.map((i) => i.incidentId)).toEqual(['new', 'old'])
  expect(s.announcement?.text).toContain('Cảnh báo mới: Người thân của bạn. Không nghe máy.')
  watch.stop()
})

test('401 on a poll signs out once and stops polling', async () => {
  const { polls, watch, onUnauthorized } = setup()
  watch.start()
  polls[0].d.reject(new SafetyApiError('unauthorized', 401))
  await flush()
  expect(onUnauthorized).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3)
  expect(polls).toHaveLength(1)
})

test('stop aborts the poll in flight and a late result is dropped', async () => {
  const { polls, watch } = setup()
  watch.start()
  watch.stop()
  expect(polls[0].signal?.aborted).toBe(true)
  polls[0].d.resolve([incident()])
  await flush()
  expect(watch.getSnapshot().incidents).toHaveLength(0)
})
