import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { vi } from 'vitest'
import { AccountMapScreen } from '@/features/individual/safety/hospital/accountMap/AccountMapScreen'
import { alertsFirst, clearAlert, raiseAlert, sampleAccounts } from '@/features/individual/safety/hospital/accountMap/accounts'
import { accountCases, type CaseDesk } from '@/features/individual/safety/hospital/accountMap/accountCase'
import type { SectionData } from '@/features/individual/safety/hospital/hospitalStore'
import type { HospitalCaseSummary } from '@/features/individual/safety/hospital/hospitalTypes'
import { HospitalView } from '@/features/individual/safety/hospital/HospitalView'
import type { MedicalStatus, MedicalView } from '@/features/individual/safety/types'
import type { AccountPin } from '@/features/individual/safety/map/accountMapView'
import { isInVietnam } from '@/features/individual/safety/map/vietMapConfig'
import { createCareApi } from '@/features/individual/safety/shared/careApi'
import { realAccounts } from '@/features/individual/safety/hospital/accountMap/realAccounts'
import { incident, noPlace } from '../fixtures'
import { detailJson, json, listJson, summaryJson } from './hospitalFixtures'

const view = vi.hoisted(() => ({ update: vi.fn(), retryTiles: vi.fn(), destroy: vi.fn() }))
vi.mock('@/features/individual/safety/map/accountMapView', () => ({ createAccountMap: vi.fn(async () => view) }))

const medical = (status: MedicalStatus): MedicalView => ({
  status, canRequestHospital: false, cannotRequestReason: null, cannotRequestReasonRaw: null, canCancel: false, requestsLeft: null,
  noHospitalReason: null, requestedAt: '2026-12-23T14:35:00Z', hospital: null, acceptedAt: null, dispatchedAt: null, arrivedAt: null,
  prompt115: false, prompt115Reason: null, emergencyCalledAt: null,
})
const NOW = Date.parse('2026-12-24T08:00:00Z')
let incidents: () => Response = () => json([])
const fetchMock = vi.fn((url: string | URL | Request) =>
  Promise.resolve(String(url).includes('/watching') ? incidents() : json(listJson(String(url).endsWith('state=open') ? [summaryJson()] : []))))
const api = createCareApi('/b', fetchMock as unknown as typeof fetch)
const section = (cases: HospitalCaseSummary[], loadedAt: number | null = NOW): SectionData => ({ cases, loadedAt })
const desk = (over: Partial<CaseDesk> = {}): CaseDesk =>
  ({ open: section([]), mine: section([]), pending: null, locked: false, onAction: vi.fn(), onOpen: vi.fn(), ...over })
const renderMap = (d: CaseDesk = desk()) => render(<AccountMapScreen api={api} token="tok" desk={d} />)
const lastPins = () => view.update.mock.lastCall![0] as AccountPin[]
const alertPins = () => lastPins().filter((p) => p.isAlert)
const items = () => within(screen.getByRole('list', { name: 'Tài khoản đã kết nối' })).getAllByRole('listitem')

beforeEach(() => {
  incidents = () => json([])
  view.update.mockClear()
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', 'test-key')
  window.history.replaceState(null, '', '/safety-call?view=hospital')
})
afterEach(() => { vi.unstubAllEnvs(); window.history.replaceState(null, '', '/') })

test('sample accounts: unique, inside the map, one alert; an alert goes to the top and clears again', () => {
  const all = sampleAccounts(NOW)
  expect(new Set(all.map((a) => a.id)).size).toBe(all.length)
  expect(all.every((a) => a.position !== null && isInVietnam(a.position))).toBe(true)
  expect(all.filter((a) => a.alert)).toHaveLength(1)
  const raised = raiseAlert(all, all[2].id, 'HEART_RATE_LOW', NOW)
  expect(alertsFirst(raised).slice(0, 2).map((a) => a.id)).toEqual([all[2].id, all[5].id])
  expect(clearAlert(raised, all[2].id)[2].alert).toBeNull()
})

test('everyone is on the map; an alert turns that pin red and is said in words, and can be cleared', async () => {
  renderMap()
  await waitFor(() => expect(view.update).toHaveBeenCalled())
  expect(lastPins()).toHaveLength(12)
  expect(alertPins()).toHaveLength(1)
  expect(screen.getByText(/dữ liệu mẫu/)).toBeInTheDocument()
  expect(screen.getByText('1 người đang có cảnh báo')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: /Mẫu Nga/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Thử cảnh báo' }))
  expect(alertPins().map((p) => p.name)).toContain('Bà Ngô Thị Mẫu Nga')
  expect(screen.getByText('2 người đang có cảnh báo')).toBeInTheDocument()
  expect(items()[0]).toHaveTextContent(/Mẫu Nga.*Nhịp tim thấp bất thường.*vừa xong/)
  expect(screen.getByText('Cảnh báo mới: Bà Ngô Thị Mẫu Nga, Mân Thái.')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Tắt cảnh báo' }))
  expect(alertPins()).toHaveLength(1)
})

test('choosing a pin on the map chooses the person in the list', async () => {
  renderMap()
  await waitFor(() => expect(view.update).toHaveBeenCalled())
  const [pins, , onSelect] = view.update.mock.lastCall! as [AccountPin[], string | null, (id: string) => void]
  act(() => onSelect(pins[0].id))
  expect(screen.getByRole('button', { name: /Mẫu An/ })).toHaveAttribute('aria-pressed', 'true')
  expect(view.update.mock.lastCall![1]).toBe(pins[0].id)
})

test('without a map key the list still works', () => {
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', '')
  renderMap()
  expect(screen.getByText(/Chưa cấu hình bản đồ VietMap/)).toBeInTheDocument()
  expect(items()).toHaveLength(12)
})

test('hospital view: "Bản đồ" replaces the lists, goes into the URL, and still shows waiting cases', async () => {
  render(<HospitalView api={api} token="tok" organization={{ id: 'h1', type: 'HOSPITAL', name: 'BV', role: 'STAFF' }} onSignOut={vi.fn()} onForbidden={vi.fn()} />)
  await screen.findByRole('button', { name: 'Nhận ca' })
  fireEvent.click(screen.getByRole('button', { name: 'Bản đồ' }))
  expect(screen.getByRole('heading', { name: 'Bản đồ tài khoản đã kết nối' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Nhận ca' })).toBeNull()
  expect(window.location.search).toBe('?view=hospital&screen=map')
  fireEvent.click(screen.getByRole('button', { name: /Danh sách ca.*1 chờ nhận/ }))
  expect(screen.getByRole('button', { name: 'Nhận ca' })).toBeInTheDocument()
  expect(window.location.search).toBe('?view=hospital')
})

test('real accounts: one per person from the newest incident, red only while open, never at an older place', () => {
  const older = incident({ incidentId: 'a', status: 'CLOSED', closedAt: '2026-12-23T10:00:00Z', alertedAt: '2026-12-23T09:00:00Z' })
  const open = incident({ incidentId: 'b', medical: medical('REQUESTED') })
  expect(realAccounts([older, open], NOW)).toEqual([expect.objectContaining({
    id: 'real-user-1', isReal: true, position: { lat: 10.7771, lng: 106.7012 }, alert: { trigger: 'HEART_RATE_HIGH', since: Date.parse('2026-12-23T14:35:00Z') },
  })])
  expect(realAccounts([older], NOW)[0].alert).toBeNull()
  expect(realAccounts([older, noPlace({ incidentId: 'c', medical: medical('REQUESTED') })], NOW)[0]).toMatchObject({ position: null, alert: { since: expect.any(Number) } })
  expect(realAccounts([open, incident({ wearerUserId: 'user-2' })], NOW)).toHaveLength(2)
})

test('a real open incident is a red pin marked "Tài khoản thật", announced, and cannot be cleared here', async () => {
  incidents = () => json([incident({ wearerDisplayName: 'Tài khoản Thử', medical: medical('REQUESTED'), lastLocation: { lat: 16.0678, lng: 108.2208, accuracyM: null, capturedAt: '2026-12-23T14:31:00Z' } })])
  renderMap()
  await waitFor(() => expect(alertPins()).toContainEqual(expect.objectContaining({ id: 'real-user-1', lat: 16.0678, lng: 108.2208 })))
  expect(screen.getByText('Tài khoản thật')).toBeInTheDocument()
  expect(screen.getByText(/^Cảnh báo mới: Tài khoản Thử/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Tài khoản Thử/ }))
  expect(screen.queryByRole('button', { name: 'Tắt cảnh báo' })).toBeNull()
})

test('real person without a position is listed and says so; a failed load is shown', async () => {
  incidents = () => json([noPlace({ wearerDisplayName: 'Tài khoản Thử' })])
  const first = renderMap()
  expect(await screen.findByText('Chưa có vị trí nên không hiện trên bản đồ')).toBeInTheDocument()
  first.unmount()
  incidents = () => json({}, 500)
  renderMap()
  expect(await screen.findByText(/Chưa tải được tài khoản thật/)).toBeInTheDocument()
})

test('an open incident is not an alert for the hospital until hospitals are asked, nor after the request is cancelled', () => {
  const alertOf = (over: Parameters<typeof incident>[0]) => realAccounts([incident(over)], NOW)[0].alert
  expect(alertOf({ status: 'RINGING', medical: medical('NONE') })).toBeNull()
  expect(alertOf({ status: 'ALERTED', medical: medical('NONE') })).toBeNull()
  expect(alertOf({ status: 'ALERTED', medical: null })).toBeNull()
  expect(alertOf({ status: 'ALERTED', medical: medical('REQUESTED') })).not.toBeNull()
  expect(alertOf({ status: 'ON_SCENE', medical: medical('ACCEPTED') })).not.toBeNull()
})

const ASKED_AT = '2026-12-23T14:35:00.123456Z'
const hospitalCase = (over: Record<string, unknown> = {}) => summaryJson({ requestedAt: ASKED_AT, ...over }) as unknown as HospitalCaseSummary
const asked = (over: Partial<MedicalView> = {}, incidentOver: Parameters<typeof incident>[0] = {}) =>
  incident({ wearerDisplayName: 'Tài khoản Thử', lastLocation: { lat: 16.0678, lng: 108.2208, accuracyM: null, capturedAt: '2026-12-23T14:31:00Z' }, medical: { ...medical('REQUESTED'), requestedAt: ASKED_AT, ...over }, ...incidentOver })
const taken = { status: 'ACCEPTED' as const, hospital: { name: 'BV Khác', phone: null }, acceptedAt: '2026-12-23T14:36:00Z' }

test('a case is matched to a person only by a request time unique on both sides, to the microsecond', () => {
  const kind = (people: ReturnType<typeof incident>[], open: HospitalCaseSummary[], mine: HospitalCaseSummary[] = [], loadedAt: number | null = NOW) =>
    accountCases(realAccounts(people, NOW), section(open, loadedAt), section(mine, loadedAt)).get('real-user-1')?.kind
  expect(kind([asked()], [hospitalCase()])).toBe('case')
  expect(kind([asked()], [], [hospitalCase({ state: 'ACCEPTED' })])).toBe('case')
  expect(kind([asked()], [hospitalCase({ requestedAt: '2026-12-23T14:35:00.123457Z' })])).toBe('notHere')
  expect(kind([asked({ requestedAt: null })], [hospitalCase({ requestedAt: null })])).toBe('notHere')
  expect(kind([asked()], [hospitalCase(), hospitalCase({ caseId: 'case-2' })])).toBe('notHere')
  expect(kind([asked(), asked({}, { incidentId: 'x', wearerUserId: 'user-2' })], [hospitalCase()])).toBe('notHere')
  expect(kind([asked()], [], [], null)).toBe('checking')
  expect(kind([asked({ status: 'NO_HOSPITAL' })], [])).toBe('noHospital')
  // Another hospital took it; this one's waiting list has not caught up.
  expect(kind([asked(taken)], [hospitalCase()])).toBe('taken')
  // Taken here: the hospital named on the incident is this one.
  expect(kind([asked(taken)], [], [hospitalCase({ state: 'ACCEPTED' })])).toBe('case')
  expect(kind([incident({ medical: medical('NONE') })], [hospitalCase()])).toBeUndefined()
})

test('a waiting case can be taken or declined on the map; without a connection nothing can be pressed', async () => {
  incidents = () => json([asked()])
  const d = desk({ open: section([hospitalCase()]) })
  const { rerender } = renderMap(d)
  const group = within(await screen.findByRole('group', { name: 'Ca của Tài khoản Thử' }))
  fireEvent.click(group.getByRole('button', { name: 'Nhận ca' }))
  expect(d.onAction).toHaveBeenLastCalledWith('case-1', { action: 'accept' })
  fireEvent.click(group.getByRole('button', { name: 'Từ chối' }))
  fireEvent.click(group.getByRole('button', { name: 'Xác nhận từ chối' }))
  expect(d.onAction).toHaveBeenLastCalledWith('case-1', { action: 'decline', reason: '' })
  rerender(<AccountMapScreen api={api} token="tok" desk={{ ...d, locked: true }} />)
  expect(group.getByRole('button', { name: 'Xác nhận từ chối' })).toBeDisabled()
})

test('a held case offers its next steps, its address, and says that the wearer reported being OK', async () => {
  incidents = () => json([asked(taken)])
  const d = desk({ mine: section([hospitalCase({ state: 'ACCEPTED', wearerSaysOk: true })]) })
  renderMap(d)
  const group = within(await screen.findByRole('group', { name: 'Ca của Tài khoản Thử' }))
  expect(group.getByText(/vừa báo là đã ổn/)).toBeInTheDocument()
  fireEvent.click(group.getByRole('button', { name: 'Xe đã xuất phát' }))
  expect(d.onAction).toHaveBeenLastCalledWith('case-1', { action: 'dispatch' })
  fireEvent.click(group.getByRole('button', { name: 'Xem địa chỉ, số điện thoại' }))
  expect(d.onOpen).toHaveBeenCalledWith('case-1')
  await waitFor(() => expect(view.update).toHaveBeenCalled())
  expect(lastPins().find((p) => p.id === 'real-user-1')).toMatchObject({ isAlert: true, isHandled: true, note: 'Đã nhận, xe chưa xuất phát' })
})

test('a case another hospital took says who has it, in the list and on the map, and offers no button', async () => {
  incidents = () => json([asked(taken)])
  renderMap(desk({ open: section([hospitalCase()]) }))
  expect(await screen.findByText(/^BV Khác đã nhận ca lúc .*Không cần cử thêm xe\.$/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Nhận ca' })).toBeNull()
  await waitFor(() => expect(view.update).toHaveBeenCalled())
  expect(lastPins().find((p) => p.id === 'real-user-1')).toMatchObject({ isAlert: true, isHandled: true, note: 'BV Khác đã nhận' })
})

test('hospital view: taking a case on the map shows the next steps at once, and its address opens in the lists', async () => {
  let state = 'OPEN'
  const accepted = { state: 'ACCEPTED', requestedAt: ASKED_AT }
  const send = vi.fn((url: string | URL | Request, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('/watching')) return Promise.resolve(json([asked()]))
    if (init?.method === 'POST') { state = 'ACCEPTED'; return Promise.resolve(json(detailJson(accepted))) }
    if (u.includes('state=')) {
      const wanted = state === 'OPEN' ? 'state=open' : 'state=mine'
      return Promise.resolve(json(listJson(u.endsWith(wanted) ? [summaryJson({ requestedAt: ASKED_AT, state })] : [])))
    }
    return Promise.resolve(json(detailJson(accepted)))
  })
  window.history.replaceState(null, '', '/safety-call?view=hospital&screen=map')
  render(<HospitalView api={createCareApi('/b', send as unknown as typeof fetch)} token="tok" organization={{ id: 'h1', type: 'HOSPITAL', name: 'BV', role: 'STAFF' }} onSignOut={vi.fn()} onForbidden={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Nhận ca' }))
  expect(await screen.findByRole('button', { name: 'Xe đã xuất phát' })).toBeInTheDocument()
  expect(screen.getByText(/^Đã nhận ca\./)).toBeInTheDocument()
  expect(send.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Xem địa chỉ, số điện thoại' }))
  expect(await screen.findByRole('heading', { name: 'Bà Nguyễn Thị Lan' })).toBeInTheDocument()
  expect(window.location.search).toBe('?view=hospital')
})
