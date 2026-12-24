import { vi } from 'vitest'
import { toCaseDetail, toCaseList, type HospitalApi } from '@/features/individual/safety/hospital/hospitalApi'
import { HospitalBoard } from '@/features/individual/safety/hospital/hospitalStore'
import type { CaseSection, HospitalCaseDetail, HospitalCaseList } from '@/features/individual/safety/hospital/hospitalTypes'
import { CareApiError } from '@/features/individual/safety/shared/http'
import { detailJson, listJson, summaryJson } from './hospitalFixtures'

const NOW = Date.parse('2026-12-23T14:40:00Z')
const list = (...cases: Array<Record<string, unknown>>): HospitalCaseList => toCaseList(listJson(cases))
const detail = (caseOver: Record<string, unknown> = {}, over: Record<string, unknown> = {}): HospitalCaseDetail =>
  toCaseDetail(detailJson(caseOver, over))

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

/** A fake hospital API: every method is a mock; lists answer from `lists` unless overridden. */
function fakeApi(lists: Partial<Record<CaseSection, HospitalCaseList>> = {}) {
  const api = {
    list: vi.fn((s: CaseSection) => Promise.resolve(lists[s] ?? list())),
    detail: vi.fn(() => Promise.resolve(detail())),
    accept: vi.fn(() => Promise.resolve(detail())),
    decline: vi.fn(() => Promise.resolve()),
    dispatch: vi.fn(() => Promise.resolve(detail({ state: 'DISPATCHED' }))),
    arrived: vi.fn(() => Promise.resolve(detail({ state: 'ARRIVED' }))),
    withdraw: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve(detail({ state: 'CLOSED', disposition: 'TRANSPORTED' }))),
  } satisfies HospitalApi
  return api
}

const board = (api: HospitalApi) => {
  const onSignOut = vi.fn()
  const onForbidden = vi.fn()
  const b = new HospitalBoard({ api, now: () => NOW, onSignOut, onForbidden })
  return { b, onSignOut, onForbidden }
}
const signal = () => new AbortController().signal
const flush = () => new Promise((r) => setTimeout(r, 0))

test('lists: open is always asked; the server clock offset is kept', async () => {
  const api = fakeApi({ open: list(summaryJson()) })
  const { b } = board(api)
  b.setSection('mine')
  await b.pollLists(signal())
  expect(api.list.mock.calls.map(([s]) => s).sort()).toEqual(['mine', 'open'])
  expect(b.getSnapshot().lists.open.cases).toHaveLength(1)
  expect(b.getSnapshot().clockOffsetMs).toBe(Date.parse('2026-12-23T14:40:05Z') - NOW)
  expect(b.serverNow()).toBe(Date.parse('2026-12-23T14:40:05Z'))
})

test('a list switch during a poll is asked before the poll ends', async () => {
  const api = fakeApi()
  const gate = deferred<HospitalCaseList>()
  api.list.mockImplementationOnce(() => gate.promise)
  const { b } = board(api)
  const run = b.pollLists(signal())
  b.setSection('closed')
  gate.resolve(list())
  await run
  expect(api.list.mock.calls.map(([s]) => s)).toEqual(['open', 'closed'])
})

test('new waiting cases are announced; the first load says how many wait', async () => {
  const api = fakeApi({ open: list(summaryJson()) })
  const { b } = board(api)
  await b.pollLists(signal())
  expect(b.getSnapshot().announcement?.text).toBe('Có 1 ca đang chờ nhận.')
  api.list.mockResolvedValueOnce(list(summaryJson(), summaryJson({ caseId: 'case-2', approxDistanceKm: null })))
  await b.pollLists(signal())
  expect(b.getSnapshot().announcement?.text).toBe('Ca mới chờ nhận: [Giả lập] Phường Bến Nghé, chưa rõ khoảng cách.')
})

test('a slow poll that started before an action cannot undo it', async () => {
  const api = fakeApi({ open: list(summaryJson()) })
  const { b } = board(api)
  await b.pollLists(signal())
  // The backend lists it under "mine" once taken.
  api.list.mockImplementation((sec: CaseSection) => Promise.resolve(sec === 'mine' ? list(summaryJson({ state: 'ACCEPTED' })) : list()))
  const slow = deferred<HospitalCaseList>()
  api.list.mockImplementationOnce(() => slow.promise)
  const poll = b.pollLists(signal())
  await b.act('case-1', { action: 'accept' })
  slow.resolve(list(summaryJson())) // old answer: case still waiting
  await poll
  const s = b.getSnapshot()
  expect(s.lists.open.cases).toEqual([])
  expect(s.lists.mine.cases.map((c) => c.caseId)).toEqual(['case-1'])
  expect(s.section).toBe('mine')
  expect(s.selected).toBe('case-1')
  expect(s.notice?.text).toBe('Đã nhận ca. Ca đã chuyển sang mục Đang xử lý.')
})

test('a second press while an action is being sent does nothing', async () => {
  const api = fakeApi({ open: list(summaryJson()) })
  const gate = deferred<HospitalCaseDetail>()
  api.accept.mockImplementationOnce(() => gate.promise)
  const { b } = board(api)
  const first = b.act('case-1', { action: 'accept' })
  expect(b.getSnapshot().pending).toEqual({ caseId: 'case-1', action: 'accept' })
  await b.act('case-1', { action: 'accept' })
  await b.act('case-1', { action: 'decline' })
  expect(api.accept).toHaveBeenCalledTimes(1)
  expect(api.decline).not.toHaveBeenCalled()
  gate.resolve(detail())
  await first
  expect(b.getSnapshot().pending).toBeNull()
})

test('409 ALREADY_ACCEPTED: told plainly, case leaves the list', async () => {
  const api = fakeApi({ open: list(summaryJson()) })
  const { b } = board(api)
  await b.pollLists(signal())
  api.list.mockResolvedValue(list())
  api.accept.mockRejectedValueOnce(new CareApiError('conflict', 409, 'ALREADY_ACCEPTED'))
  await b.act('case-1', { action: 'accept' })
  expect(b.getSnapshot().lists.open.cases).toEqual([])
  expect(b.getSnapshot().notice).toMatchObject({ tone: 'error', text: 'Bệnh viện khác đã nhận ca này.' })
})

test('409 CASE_NOT_OPEN and CASE_STATE_INVALID: clear words and a fresh load', async () => {
  const api = fakeApi({ open: list(summaryJson()) })
  const { b } = board(api)
  await b.pollLists(signal())
  api.accept.mockRejectedValueOnce(new CareApiError('conflict', 409, 'CASE_NOT_OPEN'))
  api.list.mockClear()
  await b.act('case-1', { action: 'accept' })
  expect(b.getSnapshot().notice?.text).toBe('Ca này không còn mở (đã huỷ, hết hạn hoặc đã đóng). Danh sách đã được tải lại.')
  expect(api.list).toHaveBeenCalledWith('open', expect.anything())

  b.select('case-1')
  api.dispatch.mockRejectedValueOnce(new CareApiError('conflict', 409, 'CASE_STATE_INVALID'))
  api.detail.mockClear()
  await b.act('case-1', { action: 'dispatch' })
  expect(b.getSnapshot().notice?.text).toBe('Trạng thái ca vừa thay đổi nên chưa làm được việc này. Thông tin mới nhất đã được tải lại.')
  await flush()
  expect(api.detail).toHaveBeenCalledWith('case-1', expect.anything())
})

test('identity is dropped as soon as a detail says it is not visible, and on 404', async () => {
  const api = fakeApi()
  const { b } = board(api)
  b.select('case-1')
  await b.pollDetail(signal())
  expect(b.getSnapshot().detail?.identityVisible).toBe(true)

  api.detail.mockResolvedValueOnce(detail({ state: 'CANCELLED', cancelledByFamily: true }, { identityVisible: false }))
  await b.pollDetail(signal())
  expect(b.getSnapshot().detail?.identityVisible).toBe(false)
  expect(JSON.stringify(b.getSnapshot())).not.toMatch(/Nguyễn Thị Lan|Nguyễn Huệ|Anh Minh/)

  api.detail.mockResolvedValueOnce(detail())
  await b.pollDetail(signal())
  api.detail.mockRejectedValueOnce(new CareApiError('notFound', 404, 'CASE_NOT_FOUND'))
  await b.pollDetail(signal())
  expect(b.getSnapshot()).toMatchObject({ detail: null, detailGone: true })
  expect(JSON.stringify(b.getSnapshot())).not.toMatch(/Nguyễn Thị Lan/)
})

test('closing the detail drops the identity', async () => {
  const api = fakeApi()
  const { b } = board(api)
  b.select('case-1')
  await b.pollDetail(signal())
  b.closeDetail()
  expect(b.getSnapshot()).toMatchObject({ selected: null, detail: null })
})

test('a detail answer for a case no longer open is ignored', async () => {
  const api = fakeApi()
  const gate = deferred<HospitalCaseDetail>()
  api.detail.mockImplementationOnce(() => gate.promise)
  const { b } = board(api)
  b.select('case-1')
  const poll = b.pollDetail(signal())
  b.select('case-2')
  gate.resolve(detail())
  await poll
  expect(b.getSnapshot().detail).toBeNull()
})

test('401 on an action ends the session once; 403 NOT_ORGANIZATION_MEMBER shows no-role; nothing more is sent', async () => {
  const api = fakeApi({ open: list(summaryJson()) })
  const { b, onSignOut, onForbidden } = board(api)
  api.accept.mockRejectedValueOnce(new CareApiError('unauthorized', 401))
  await b.act('case-1', { action: 'accept' })
  expect(onSignOut).toHaveBeenCalledWith(true)
  b.handlePollError(new CareApiError('unauthorized', 401))
  expect(onSignOut).toHaveBeenCalledTimes(1)
  await b.act('case-1', { action: 'accept' })
  expect(api.accept).toHaveBeenCalledTimes(1)

  const other = board(fakeApi())
  other.b.handlePollError(new CareApiError('forbidden', 403, 'NOT_ORGANIZATION_MEMBER'))
  expect(other.onForbidden).toHaveBeenCalledTimes(1)
  expect(onForbidden).not.toHaveBeenCalled()
})

test('a network failure on an action keeps the data and says the result is unknown', async () => {
  const api = fakeApi({ open: list(summaryJson()) })
  const { b } = board(api)
  await b.pollLists(signal())
  api.accept.mockRejectedValueOnce(new CareApiError('network'))
  api.list.mockRejectedValue(new CareApiError('network'))
  await b.act('case-1', { action: 'accept' })
  await flush()
  expect(b.getSnapshot().lists.open.cases).toHaveLength(1)
  expect(b.getSnapshot().notice?.text).toBe('Mất kết nối, chưa rõ InsideSync đã ghi nhận hay chưa. Hãy xem lại mục Đang xử lý trước khi bấm lại.')
})

test('withdraw and decline take the case off the lists; close moves it to finished', async () => {
  const api = fakeApi({ open: list(summaryJson({ caseId: 'w' })), mine: list(summaryJson({ caseId: 'm', state: 'ARRIVED' })) })
  api.list.mockImplementation((s: CaseSection) => Promise.resolve(s === 'open' ? list(summaryJson({ caseId: 'w' })) : list(summaryJson({ caseId: 'm', state: 'ARRIVED' }))))
  const { b } = board(api)
  b.setSection('mine')
  await b.pollLists(signal())
  api.list.mockImplementation(() => new Promise(() => {})) // later polls never answer
  await b.act('w', { action: 'decline', reason: 'hết xe' })
  expect(api.decline).toHaveBeenCalledWith('w', 'hết xe')
  expect(b.getSnapshot().lists.open.cases).toEqual([])
  api.close.mockResolvedValueOnce(detail({ caseId: 'm', state: 'CLOSED', disposition: 'TRANSPORTED' }))
  await b.act('m', { action: 'close', disposition: 'TRANSPORTED' })
  expect(api.close).toHaveBeenCalledWith('m', 'TRANSPORTED')
  expect(b.getSnapshot().lists.mine.cases).toEqual([])
  expect(b.getSnapshot().lists.closed.cases.map((c) => [c.caseId, c.state])).toEqual([['m', 'CLOSED']])
})
