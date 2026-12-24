import { vi } from 'vitest'
import { createSafetyApi, toWatchedIncident } from '@/features/individual/safety/api'
import { REQUEST_TIMEOUT_MS } from '@/features/individual/safety/shared/deadline'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const call = (f: ReturnType<typeof vi.fn>, n = 0) => f.mock.calls[n] as unknown as [string, RequestInit]

const MEDICAL = {
  status: 'ACCEPTED', canRequestHospital: false, cannotRequestReason: 'ALREADY_OPEN', canCancel: true, requestsLeft: 2,
  noHospitalReason: null, requestedAt: '2026-12-23T14:33:00Z', hospital: { name: 'BV Thử', phone: '0281234567' },
  acceptedAt: '2026-12-23T14:35:00Z', dispatchedAt: null, arrivedAt: null, prompt115: false, prompt115Reason: null, emergencyCalledAt: null,
}

test('an older backend (no medical, no helpers, no canResolve) reads as such: nothing about hospitals, close still offered', () => {
  const i = toWatchedIncident({ incidentId: 'i1', status: 'ALERTED' })
  expect(i).toMatchObject({ medical: null, helpers: null, canResolve: true, closeReason: null, closedAt: null, wearerSaysOkAt: null })
})

test('the phase-2 fields are read; unknown enum values read as null, not as a known value', () => {
  const i = toWatchedIncident({
    incidentId: 'i1', status: 'ON_SCENE', closeReason: 'SOMETHING_NEW', canResolve: false, wearerPhone: '0901234567', areaName: 'Q1',
    helpers: [{ displayName: 'Chị Hoa', response: 'ON_MY_WAY', respondedAt: '2026-12-23T14:33:00Z', isMe: false }, { displayName: 'X', response: 'TELEPORTED' }, 'bad'],
    medical: { ...MEDICAL, status: 'BEAMED_UP', prompt115: true, prompt115Reason: 'NEW_REASON', cannotRequestReason: 'NEW_ONE' },
  })!
  expect(i.canResolve).toBe(false)
  expect(i.closeReason).toBeNull()
  expect(i.helpers).toEqual([
    { displayName: 'Chị Hoa', response: 'ON_MY_WAY', respondedAt: '2026-12-23T14:33:00Z', isMe: false },
    { displayName: 'X', response: null, respondedAt: null, isMe: false },
  ])
  expect(i.medical).toMatchObject({ status: null, prompt115: true, prompt115Reason: null, cannotRequestReason: null, cannotRequestReasonRaw: 'NEW_ONE', hospital: { name: 'BV Thử', phone: '0281234567' } })
})

test('hospital-request posts the reason and reads the MedicalViewDto', async () => {
  const f = vi.fn(async () => json(MEDICAL))
  const m = await createSafetyApi('/x', f).requestHospital('tok', 'i 1', 'ON_SCENE_ASSESSMENT')
  const [url, init] = call(f)
  expect(url).toBe('/x/safety-incidents/i%201/hospital-request')
  expect(init.method).toBe('POST')
  expect(JSON.parse(String(init.body))).toEqual({ reason: 'ON_SCENE_ASSESSMENT' })
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  expect(m).toMatchObject({ status: 'ACCEPTED', canCancel: true, hospital: { name: 'BV Thử' } })
})

test('cancel and emergency-called post to their paths', async () => {
  const f = vi.fn(async () => json(MEDICAL))
  const api = createSafetyApi('/x', f)
  await api.cancelHospital('tok', 'i1', 'NOT_NEEDED')
  await api.emergencyCalled('tok', 'i1')
  expect(call(f, 0)[0]).toBe('/x/safety-incidents/i1/hospital-request/cancel')
  expect(JSON.parse(String(call(f, 0)[1].body))).toEqual({ reason: 'NOT_NEEDED' })
  expect(call(f, 1)[0]).toBe('/x/safety-incidents/i1/emergency-called')
  expect(JSON.parse(String(call(f, 1)[1].body))).toEqual({})
})

test('RESOLVED carries cancelHospital only when asked', async () => {
  const f = vi.fn(async () => json({ incidentId: 'i1', status: 'CLOSED', closeReason: 'HELPER_RESOLVED', myResponse: 'RESOLVED' }))
  const api = createSafetyApi('/x', f)
  await api.answer('tok', 'i1', 'RESOLVED', undefined, { cancelHospital: true })
  await api.answer('tok', 'i1', 'ON_MY_WAY', undefined, { cancelHospital: true })
  expect(JSON.parse(String(call(f, 0)[1].body))).toEqual({ response: 'RESOLVED', cancelHospital: true })
  expect(JSON.parse(String(call(f, 1)[1].body))).toEqual({ response: 'ON_MY_WAY' })
})

test('409 keeps errorCode and errors.reason; 404 is notFound; 403 still signs out', async () => {
  const err = { success: false, message: 'x', errorCode: 'HOSPITAL_REQUEST_NOT_ALLOWED', status: 409, errors: { reason: 'NOT_ON_SCENE' } }
  await expect(createSafetyApi('/x', async () => json(err, 409)).requestHospital('t', 'i', null))
    .rejects.toMatchObject({ kind: 'conflict', status: 409, errorCode: 'HOSPITAL_REQUEST_NOT_ALLOWED', reason: 'NOT_ON_SCENE' })
  await expect(createSafetyApi('/x', async () => json({ errorCode: 'HOSPITAL_SHARING_NOT_CONSENTED', errors: null }, 409)).requestHospital('t', 'i', null))
    .rejects.toMatchObject({ kind: 'conflict', errorCode: 'HOSPITAL_SHARING_NOT_CONSENTED', reason: null })
  await expect(createSafetyApi('/x', async () => json({}, 404)).requestHospital('t', 'i', null)).rejects.toMatchObject({ kind: 'notFound' })
  await expect(createSafetyApi('/x', async () => new Response('oops', { status: 409 })).requestHospital('t', 'i', null))
    .rejects.toMatchObject({ kind: 'conflict', errorCode: null })
  await expect(createSafetyApi('/x', async () => json({}, 403)).requestHospital('t', 'i', null)).rejects.toMatchObject({ kind: 'unauthorized' })
})

test('a hospital action with no reply in time is a network error (it may have reached the backend)', async () => {
  vi.useFakeTimers()
  try {
    const stalled = (_u: unknown, init?: RequestInit) => new Promise<Response>((_r, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    })
    const result = expect(createSafetyApi('/x', stalled).requestHospital('t', 'i', null)).rejects.toMatchObject({ kind: 'network' })
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    await result
  } finally {
    vi.useRealTimers()
  }
})
