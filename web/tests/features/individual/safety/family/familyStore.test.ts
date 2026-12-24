import { vi } from 'vitest'
import { SafetyApiError, type SafetyApi } from '@/features/individual/safety/api'
import type { HelperAnswerResult, MedicalView, WatchedIncident } from '@/features/individual/safety/types'
import { POLL_INTERVAL_MS, RECENTLY_CLOSED_MS, SafetyWatch, type DismissedStore } from '@/features/individual/safety/watchStore'
import { NOW } from '../fixtures'
import { medical, phase2 } from './familyFixtures'

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function setup(dismissed?: DismissedStore) {
  const polls: ReturnType<typeof deferred<WatchedIncident[]>>[] = []
  const answers: ReturnType<typeof deferred<HelperAnswerResult>>[] = []
  const medicals: ReturnType<typeof deferred<MedicalView>>[] = []
  const api: SafetyApi = {
    login: vi.fn(),
    watching: vi.fn(() => { const d = deferred<WatchedIncident[]>(); polls.push(d); return d.promise }),
    answer: vi.fn(() => { const d = deferred<HelperAnswerResult>(); answers.push(d); return d.promise }),
    requestHospital: vi.fn(() => { const d = deferred<MedicalView>(); medicals.push(d); return d.promise }),
    cancelHospital: vi.fn(() => { const d = deferred<MedicalView>(); medicals.push(d); return d.promise }),
    emergencyCalled: vi.fn(() => { const d = deferred<MedicalView>(); medicals.push(d); return d.promise }),
  }
  const watch = new SafetyWatch({ api, token: 'tok', now: () => NOW, onUnauthorized: vi.fn(), dismissed })
  return { api, polls, answers, medicals, watch }
}

const flush = () => vi.advanceTimersByTimeAsync(0)
const nextPoll = () => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
const iso = (ms: number) => new Date(ms).toISOString()

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('closed incidents from the server (recentlyClosed)', () => {
  test('an open alert that the server reports CLOSED becomes a closed card with the server reason and time, announced', async () => {
    const { polls, watch } = setup()
    watch.start()
    polls[0].resolve([phase2()])
    await flush()
    await nextPoll()
    polls[1].resolve([phase2({ status: 'CLOSED', closeReason: 'HOSPITAL_HANDLED', closedAt: iso(NOW - 60_000) })])
    await flush()
    const s = watch.getSnapshot()
    expect(s.incidents).toHaveLength(0)
    expect(s.closed).toHaveLength(1)
    expect(s.closed[0]).toMatchObject({ closedAt: NOW - 60_000, byMe: false })
    expect(s.closed[0].incident.closeReason).toBe('HOSPITAL_HANDLED')
    expect(s.announcement?.text).toBe('Cảnh báo của Bà Lan đã đóng.')
    watch.stop()
  })

  test('on a fresh page (reload), a recently closed alert shows quietly as closed, never as a new alert', async () => {
    const { polls, watch } = setup()
    watch.start()
    polls[0].resolve([phase2({ status: 'CLOSED', closeReason: 'USER_OK_LATE', closedAt: iso(NOW - 10 * 60_000) })])
    await flush()
    const s = watch.getSnapshot()
    expect(s.incidents).toHaveLength(0)
    expect(s.closed.map((c) => c.closedAt)).toEqual([NOW - 10 * 60_000])
    expect(s.announcement).toBeNull()
    watch.stop()
  })

  test('closed long ago and never seen open: not shown at all', async () => {
    const { polls, watch } = setup()
    watch.start()
    polls[0].resolve([phase2({ status: 'CLOSED', closeReason: 'EXPIRED', closedAt: iso(NOW - RECENTLY_CLOSED_MS - 60_000) })])
    await flush()
    expect(watch.getSnapshot().closed).toHaveLength(0)
    watch.stop()
  })

  test('a dismissed closed card does not come back on the next polls, nor after a reload', async () => {
    let saved: readonly string[] = []
    const store: DismissedStore = { load: () => saved, save: (ids) => { saved = ids } }
    const closedOne = phase2({ status: 'CLOSED', closeReason: 'HELPER_RESOLVED', closedAt: iso(NOW - 60_000) })
    const first = setup(store)
    first.watch.start()
    first.polls[0].resolve([closedOne])
    await flush()
    first.watch.dismiss('inc-1')
    expect(saved).toEqual(['inc-1'])
    await nextPoll()
    first.polls[1].resolve([closedOne])
    await flush()
    expect(first.watch.getSnapshot().closed).toHaveLength(0)
    first.watch.stop()

    const reloaded = setup(store)
    reloaded.watch.start()
    reloaded.polls[0].resolve([closedOne])
    await flush()
    expect(reloaded.watch.getSnapshot().closed).toHaveLength(0)
    reloaded.watch.stop()
  })

  test('an alert that reopens is shown again even after its closed card was dismissed', async () => {
    const { polls, watch } = setup()
    watch.start()
    polls[0].resolve([phase2({ status: 'CLOSED', closedAt: iso(NOW) })])
    await flush()
    watch.dismiss('inc-1')
    await nextPoll()
    polls[1].resolve([phase2({ status: 'ON_SCENE' })])
    await flush()
    expect(watch.getSnapshot().incidents.map((i) => i.incidentId)).toEqual(['inc-1'])
    expect(watch.getSnapshot().closed).toHaveLength(0)
    watch.stop()
  })

  test('an unknown status (newer backend) stays an open alert', async () => {
    const { polls, watch } = setup()
    watch.start()
    polls[0].resolve([phase2({ status: null })])
    await flush()
    expect(watch.getSnapshot().incidents).toHaveLength(1)
    watch.stop()
  })
})

describe('hospital actions', () => {
  test('a poll that left before a confirmed request cannot overwrite it; a later poll is the server word', async () => {
    const { polls, medicals, watch, api } = setup()
    watch.start()
    polls[0].resolve([phase2({ medical: medical({ canRequestHospital: true }) })])
    await flush()
    await nextPoll() // poll 2 leaves before the request is confirmed
    void watch.requestHospital('inc-1')
    expect(api.requestHospital).toHaveBeenCalledWith('tok', 'inc-1', 'RED_FLAG', expect.any(AbortSignal))
    expect(watch.getSnapshot().medicalActions['inc-1']).toEqual({ sending: 'request' })
    medicals[0].resolve(medical({ status: 'REQUESTED', requestedAt: iso(NOW) }))
    await flush()
    expect(watch.getSnapshot().incidents[0].medical?.status).toBe('REQUESTED')
    expect(watch.getSnapshot().announcement?.text).toBe('Đã gửi yêu cầu tới bệnh viện.')
    polls[1].resolve([phase2({ medical: medical({ canRequestHospital: true }) })]) // old view
    await flush()
    expect(watch.getSnapshot().incidents[0].medical?.status).toBe('REQUESTED')
    await nextPoll()
    polls[2].resolve([phase2({ medical: medical({ status: 'ACCEPTED', hospital: { name: 'BV', phone: null } }) })])
    await flush()
    expect(watch.getSnapshot().incidents[0].medical?.status).toBe('ACCEPTED')
    watch.stop()
  })

  test('no answer in time: "not confirmed", never "failed"; the next poll that left after it settles it', async () => {
    const { polls, medicals, watch } = setup()
    watch.start()
    polls[0].resolve([phase2({ medical: medical({ canRequestHospital: true }) })])
    await flush()
    void watch.requestHospital('inc-1')
    medicals[0].reject(new SafetyApiError('network'))
    await flush()
    expect(watch.getSnapshot().medicalActions['inc-1']).toEqual({ unconfirmed: 'request' })
    // refresh() polled at once; that poll left after the timeout, so it settles the state.
    expect(polls).toHaveLength(2)
    polls[1].resolve([phase2({ medical: medical({ status: 'REQUESTED' }) })])
    await flush()
    expect(watch.getSnapshot().medicalActions['inc-1']).toEqual({ rechecked: true })
    expect(watch.getSnapshot().incidents[0].medical?.status).toBe('REQUESTED')
    watch.stop()
  })

  test.each([
    ['HOSPITAL_SHARING_NOT_CONSENTED', null, { kind: 'notConsented' }],
    ['HOSPITAL_REQUEST_NOT_ALLOWED', 'LIMIT_REACHED', { kind: 'notAllowed', reason: 'LIMIT_REACHED' }],
    ['HOSPITAL_REQUEST_NOT_ALLOWED', 'SOMETHING_NEW', { kind: 'notAllowed', reason: null }],
    ['CASE_STATE_INVALID', null, { kind: 'rejected' }],
  ])('409 %s (%s) is kept as a reason, not a generic failure', async (code, reason, error) => {
    const { polls, medicals, watch } = setup()
    watch.start()
    polls[0].resolve([phase2({ medical: medical({ canRequestHospital: true }) })])
    await flush()
    void watch.requestHospital('inc-1')
    medicals[0].reject(new SafetyApiError('conflict', 409, code, reason))
    await flush()
    expect(watch.getSnapshot().medicalActions['inc-1']).toEqual({ error })
    watch.stop()
  })

  test('cancel sends the reason and shows the returned state', async () => {
    const { polls, medicals, watch, api } = setup()
    watch.start()
    polls[0].resolve([phase2({ medical: medical({ status: 'ACCEPTED', canCancel: true }) })])
    await flush()
    void watch.cancelHospital('inc-1', 'EMERGENCY_115_ARRIVED')
    expect(api.cancelHospital).toHaveBeenCalledWith('tok', 'inc-1', 'EMERGENCY_115_ARRIVED', expect.any(AbortSignal))
    medicals[0].resolve(medical({ status: 'NONE' }))
    await flush()
    expect(watch.getSnapshot().incidents[0].medical?.status).toBe('NONE')
    expect(watch.getSnapshot().announcement?.text).toBe('Đã huỷ yêu cầu bệnh viện.')
    watch.stop()
  })

  test('"Gọi 115" is recorded without waiting; a failure only notes it was not recorded', async () => {
    const { polls, medicals, watch, api } = setup()
    watch.start()
    polls[0].resolve([phase2()])
    await flush()
    watch.emergencyCalled('inc-1')
    watch.emergencyCalled('inc-1') // a second press while the first is in flight sends nothing more
    expect(api.emergencyCalled).toHaveBeenCalledTimes(1)
    medicals[0].reject(new SafetyApiError('network'))
    await flush()
    expect(watch.getSnapshot().emergencyNotRecorded).toEqual({ 'inc-1': true })
    watch.emergencyCalled('inc-1')
    medicals[1].resolve(medical({ emergencyCalledAt: iso(NOW) }))
    await flush()
    expect(watch.getSnapshot().emergencyNotRecorded).toEqual({})
    expect(watch.getSnapshot().incidents[0].medical?.emergencyCalledAt).toBe(iso(NOW))
    watch.stop()
  })

  test('the backend newly asking for 115 is read out', async () => {
    const { polls, watch } = setup()
    watch.start()
    polls[0].resolve([phase2({ medical: medical({ status: 'REQUESTED' }) })])
    await flush()
    await nextPoll()
    polls[1].resolve([phase2({ medical: medical({ status: 'REQUESTED', prompt115: true, prompt115Reason: 'NO_ACCEPT_YET' }) })])
    await flush()
    expect(watch.getSnapshot().announcement?.text).toBe('Bà Lan: Chưa bệnh viện nào nhận. Hãy gọi 115 ngay. Yêu cầu vẫn đang mở.')
    watch.stop()
  })
})

describe('answers', () => {
  test('RESOLVED with cancelHospital closes as mine and notes the hospital was cancelled', async () => {
    const { polls, answers, watch, api } = setup()
    watch.start()
    polls[0].resolve([phase2({ medical: medical({ status: 'DISPATCHED' }) })])
    await flush()
    void watch.answer('inc-1', 'RESOLVED', { cancelHospital: true })
    expect(api.answer).toHaveBeenCalledWith('tok', 'inc-1', 'RESOLVED', expect.any(AbortSignal), { cancelHospital: true })
    answers[0].resolve({ incidentId: 'inc-1', status: 'CLOSED', closeReason: 'HELPER_RESOLVED', myResponse: 'RESOLVED' })
    await flush()
    expect(watch.getSnapshot().closed[0]).toMatchObject({ byMe: true, cancelledHospital: true })
    watch.stop()
  })

  test('an answer with no reply in time is unconfirmed; a later poll that shows it clears the note', async () => {
    const { polls, answers, watch } = setup()
    watch.start()
    polls[0].resolve([phase2()])
    await flush()
    void watch.answer('inc-1', 'ON_MY_WAY')
    answers[0].reject(new SafetyApiError('network'))
    await flush()
    expect(watch.getSnapshot().answers['inc-1']).toEqual({ unconfirmed: 'ON_MY_WAY' })
    polls[1].resolve([phase2({ myResponse: 'ON_MY_WAY', status: 'ACKNOWLEDGED' })])
    await flush()
    expect(watch.getSnapshot().answers['inc-1']).toEqual({})
    expect(watch.getSnapshot().incidents[0].myResponse).toBe('ON_MY_WAY')
    watch.stop()
  })

  test('an unconfirmed answer the server does not have becomes "not sent", which can be retried', async () => {
    const { polls, answers, watch } = setup()
    watch.start()
    polls[0].resolve([phase2()])
    await flush()
    void watch.answer('inc-1', 'ARRIVED')
    answers[0].reject(new SafetyApiError('network'))
    await flush()
    polls[1].resolve([phase2()])
    await flush()
    expect(watch.getSnapshot().answers['inc-1']).toEqual({ failed: 'ARRIVED' })
    watch.stop()
  })
})
