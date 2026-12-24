import { vi } from 'vitest'
import { createHospitalApi, toCaseDetail, toCaseList, toCaseSummary } from '@/features/individual/safety/hospital/hospitalApi'
import { createCareApi } from '@/features/individual/safety/shared/careApi'
import { CareApiError } from '@/features/individual/safety/shared/http'
import { detailJson, errorJson, json, listJson, noContent, summaryJson } from './hospitalFixtures'

describe('readers', () => {
  test('a summary keeps only the allowed keys, even when the backend sends more', () => {
    const s = toCaseSummary({ ...summaryJson(), wearer: { displayName: 'Lộ' }, addressLine: 'Lộ', phone: '090' })
    expect(s).not.toBeNull()
    expect(Object.keys(s!).sort()).toEqual([
      'acceptedAt', 'ageBand', 'approxDistanceKm', 'areaName', 'arrivedAt', 'cancelledByFamily', 'caseId', 'closedAt',
      'disposition', 'dispatchOverdue', 'dispatchedAt', 'emergencyCalled', 'helperOnScene', 'outcome', 'prompt115',
      'requestedAt', 'state', 'triggerKind', 'wearerSaysOk',
    ].sort())
    expect(JSON.stringify(s)).not.toContain('Lộ')
  })

  test('unknown enum values from a newer backend read as null, not as a crash', () => {
    const s = toCaseSummary(summaryJson({ state: 'EN_ROUTE_BY_DRONE', outcome: 'NEW', ageBand: '90_PLUS', triggerKind: 'SPO2', disposition: 'X' }))
    expect(s).toMatchObject({ state: null, outcome: null, ageBand: null, triggerKind: null, disposition: null })
  })

  test('distance: null stays null, a number is rounded, a negative one is unknown', () => {
    expect(toCaseSummary(summaryJson({ approxDistanceKm: null }))!.approxDistanceKm).toBeNull()
    expect(toCaseSummary(summaryJson({ approxDistanceKm: 6.4 }))!.approxDistanceKm).toBe(6)
    expect(toCaseSummary(summaryJson({ approxDistanceKm: -1 }))!.approxDistanceKm).toBeNull()
  })

  test('a list drops cases without an id and reads the server time', () => {
    const list = toCaseList(listJson([summaryJson(), { state: 'OPEN' }, 'x', summaryJson({ caseId: 'case-2' })]))
    expect(list.cases.map((c) => c.caseId)).toEqual(['case-1', 'case-2'])
    expect(list.serverTimeMs).toBe(Date.parse('2026-12-23T14:40:05Z'))
    expect(() => toCaseList({ cases: null })).toThrow(CareApiError)
  })

  test.each([false, undefined, 'true', 1, null])('identityVisible = %s: wearer, place and helpers are never read', (visible) => {
    const d = toCaseDetail(detailJson({ state: 'OPEN' }, { identityVisible: visible }))
    expect(d.identityVisible).toBe(false)
    expect('identity' in d).toBe(false)
    expect(JSON.stringify(d)).not.toMatch(/Nguyễn Thị Lan|Nguyễn Huệ|Anh Minh|901/)
  })

  test('identityVisible = true: identity is read, places may be null', () => {
    const d = toCaseDetail(detailJson({}, { place: { addressLine: null, areaName: null, home: null, lastLocation: null } }))
    expect(d.identityVisible).toBe(true)
    if (!d.identityVisible) throw new Error('unreachable')
    expect(d.identity.wearer).toEqual({ displayName: 'Bà Nguyễn Thị Lan', phone: '+84 901 234 567' })
    expect(d.identity.place).toEqual({ addressLine: null, areaName: null, home: null, lastLocation: null })
    expect(d.identity.helpersOnScene).toEqual([{ displayName: 'Anh Minh', phone: '0912 000 111' }])
  })

  test('a detail without a readable case is a bad response', () => {
    expect(() => toCaseDetail({ identityVisible: true })).toThrow(CareApiError)
  })
})

describe('endpoints', () => {
  const calls: Array<{ url: string; method: string; body: unknown; auth: string | null }> = []
  let answer: (url: string) => Response
  const fetchImpl = vi.fn((url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined, auth: headers.get('Authorization') })
    return Promise.resolve(answer(String(url)))
  })
  const api = createHospitalApi(createCareApi('/b', fetchImpl as unknown as typeof fetch), 'tok')

  beforeEach(() => { calls.length = 0 })

  test('list and detail', async () => {
    answer = () => json(listJson([summaryJson()]))
    await api.list('mine')
    answer = () => json(detailJson())
    await api.detail('case/1')
    expect(calls).toEqual([
      { url: '/b/care/hospital/cases?state=mine', method: 'GET', body: undefined, auth: 'Bearer tok' },
      { url: '/b/care/hospital/cases/case%2F1', method: 'GET', body: undefined, auth: 'Bearer tok' },
    ])
  })

  test('each action posts to its endpoint with the plan body', async () => {
    answer = (url) => (/(decline|withdraw)$/.test(url) ? noContent() : json(detailJson()))
    await api.accept('c1')
    await api.decline('c1')
    await api.decline('c1', '  hết xe  ')
    await api.dispatch('c1')
    await api.arrived('c1')
    await api.withdraw('c1', '  xe hỏng ')
    await api.close('c1', 'TRANSPORTED')
    await api.close('c1', 'NOT_NEEDED')
    expect(calls.map((c) => [c.method, c.url.replace('/b/care/hospital/cases/', ''), c.body])).toEqual([
      ['POST', 'c1/accept', {}],
      ['POST', 'c1/decline', {}],
      ['POST', 'c1/decline', { reason: 'hết xe' }],
      ['POST', 'c1/dispatch', {}],
      ['POST', 'c1/arrived', {}],
      ['POST', 'c1/withdraw', { reason: 'xe hỏng' }],
      ['POST', 'c1/close', { disposition: 'TRANSPORTED' }],
      ['POST', 'c1/close', { disposition: 'NOT_NEEDED' }],
    ])
  })

  test('409 ALREADY_ACCEPTED comes back as a conflict with its code', async () => {
    answer = () => json(errorJson(409, 'ALREADY_ACCEPTED'), 409)
    await expect(api.accept('c1')).rejects.toMatchObject({ kind: 'conflict', errorCode: 'ALREADY_ACCEPTED' })
  })
})
