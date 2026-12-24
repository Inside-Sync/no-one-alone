import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { vi } from 'vitest'
import { HospitalView } from '@/features/individual/safety/hospital/HospitalView'
import { createCareApi, type CareOrganization } from '@/features/individual/safety/shared/careApi'
import { detailJson, errorJson, HELPER, json, listJson, noContent, PLACE, summaryJson, WEARER } from './hospitalFixtures'

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>
let handler: Handler
const fetchMock = vi.fn((url: string | URL | Request, init?: RequestInit) => Promise.resolve(handler(String(url), init ?? {})))
const posts = () => fetchMock.mock.calls
  .filter(([, init]) => init?.method === 'POST')
  .map(([url, init]) => [String(url).replace('/b/care/hospital/cases/', ''), init?.body ? JSON.parse(String(init.body)) : undefined])

const ORG: CareOrganization = { id: 'h1', type: 'HOSPITAL', name: '[Giả lập] Bệnh viện Thử', role: 'STAFF' }

/** Lists per `state`, detail per case; anything else 404. */
function backend(lists: Partial<Record<string, unknown[]>>, details: Record<string, unknown> = {}, actions: Record<string, () => Response> = {}): Handler {
  return (url) => {
    const m = /\/care\/hospital\/cases\?state=(\w+)$/.exec(url)
    if (m) return json(listJson(lists[m[1]] ?? []))
    const a = /\/care\/hospital\/cases\/([^/]+)\/(\w+)$/.exec(url)
    if (a) return actions[a[2]]?.() ?? json(errorJson(404, 'CASE_NOT_FOUND'), 404)
    const d = /\/care\/hospital\/cases\/([^/?]+)$/.exec(url)
    if (d && details[d[1]]) return json(details[d[1]])
    return json(errorJson(404, 'CASE_NOT_FOUND'), 404)
  }
}

function renderView() {
  const onSignOut = vi.fn()
  const onForbidden = vi.fn()
  const api = createCareApi('/b', fetchMock as unknown as typeof fetch)
  const utils = render(<HospitalView api={api} token="tok" organization={ORG} onSignOut={onSignOut} onForbidden={onForbidden} />)
  return { ...utils, onSignOut, onForbidden }
}

const IDENTITY = /Nguyễn Thị Lan|Nguyễn Huệ|Anh Minh|901 234|0912/

beforeEach(() => { fetchMock.mockClear() })

test('waiting case: summary only, keep-open strip, no identity even if the backend leaks it, never "bệnh nhân"', async () => {
  // A broken backend sends identity on a waiting case: in the summary and in the detail.
  handler = backend({ open: [{ ...summaryJson({ approxDistanceKm: null }), wearer: WEARER, place: PLACE, helpersOnScene: [HELPER] }] },
    { 'case-1': detailJson({ state: 'OPEN' }, { identityVisible: false }) })
  renderView()
  const card = (await screen.findByRole('heading', { name: '[Giả lập] Phường Bến Nghé' })).closest('article')!
  expect(screen.getByText('Giữ trang này mở để nhận ca. Khi đóng trang, bệnh viện không nhận được ca mới.')).toBeInTheDocument()
  const c = within(card)
  expect(c.getByText('Yêu cầu hỗ trợ')).toBeInTheDocument()
  expect(c.getByText('Chưa rõ khoảng cách')).toBeInTheDocument()
  expect(c.getByText('Có dấu hiệu nguy hiểm (đau ngực, khó thở, choáng, ngã)')).toBeInTheDocument()
  expect(c.getByText('70–79')).toBeInTheDocument()
  expect(c.getByText(/^Đã chờ /)).toBeInTheDocument()
  expect(c.getByText('Tên, địa chỉ và số điện thoại chỉ hiện sau khi bệnh viện nhận ca.')).toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(IDENTITY)
  expect(document.body.textContent!.toLowerCase()).not.toContain('bệnh nhân')
  expect(screen.getByRole('tab', { name: /Chờ nhận/ })).toHaveAttribute('aria-selected', 'true')
  expect(await screen.findByText('Có 1 ca đang chờ nhận.')).toBeInTheDocument() // polite live region
})

test('Nhận ca: POST accept, the case moves to "Đang xử lý" with name, tel: link and map links; heading focused', async () => {
  const accepted = detailJson({ state: 'ACCEPTED' })
  handler = backend({ open: [summaryJson()] }, { 'case-1': accepted }, { accept: () => json(accepted) })
  renderView()
  fireEvent.click(await screen.findByRole('button', { name: 'Nhận ca' }))
  handler = backend({ mine: [summaryJson({ state: 'ACCEPTED' })] }, { 'case-1': accepted })
  const title = await screen.findByRole('heading', { level: 2, name: 'Bà Nguyễn Thị Lan' })
  expect(posts()).toEqual([['case-1/accept', {}]])
  await waitFor(() => expect(title).toHaveFocus())
  expect(screen.getByRole('tab', { name: /Đang xử lý/ })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('link', { name: 'Gọi +84 901 234 567' })).toHaveAttribute('href', 'tel:+84901234567')
  expect(screen.getByRole('link', { name: 'Gọi 0912 000 111' })).toHaveAttribute('href', 'tel:0912000111')
  const home = screen.getByRole('link', { name: /Mở đường tới nhà/ })
  expect(home).toHaveAttribute('href', 'https://www.google.com/maps/dir/?api=1&destination=10.7769,106.7009')
  expect(home).toHaveAttribute('target', '_blank')
  expect(screen.getByText('12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh')).toBeInTheDocument()
})

test('409 ALREADY_ACCEPTED: "Bệnh viện khác đã nhận ca này." and the case leaves the list', async () => {
  handler = backend({ open: [summaryJson()] }, {}, { accept: () => json(errorJson(409, 'ALREADY_ACCEPTED'), 409) })
  renderView()
  fireEvent.click(await screen.findByRole('button', { name: 'Nhận ca' }))
  handler = backend({ open: [] })
  expect(await screen.findByRole('alert')).toHaveTextContent('Bệnh viện khác đã nhận ca này.')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Nhận ca' })).toBeNull())
  expect(document.body.textContent).not.toMatch(IDENTITY)
})

test('Từ chối asks first, then posts decline with the optional reason; focus returns on cancel', async () => {
  handler = backend({ open: [summaryJson()] }, {}, { decline: () => noContent() })
  renderView()
  const decline = await screen.findByRole('button', { name: 'Từ chối' })
  fireEvent.click(decline)
  const field = screen.getByLabelText('Lý do (không bắt buộc)')
  expect(field).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
  expect(screen.getByRole('button', { name: 'Từ chối' })).toHaveFocus()
  expect(posts()).toEqual([])
  fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }))
  fireEvent.change(screen.getByLabelText('Lý do (không bắt buộc)'), { target: { value: 'Hết xe' } })
  handler = backend({ open: [] }, {}, { decline: () => noContent() })
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận từ chối' }))
  expect(await screen.findByText('Đã từ chối ca.')).toBeInTheDocument()
  expect(posts()).toEqual([['case-1/decline', { reason: 'Hết xe' }]])
})

test('held case: Xe đã xuất phát, Xe đã tới, withdraw needs a reason, close needs a result', async () => {
  const mine = [summaryJson({ state: 'ACCEPTED' })]
  let state = 'ACCEPTED'
  const current = () => detailJson({ state })
  handler = backend({ mine }, { 'case-1': current() }, {
    dispatch: () => { state = 'DISPATCHED'; return json(current()) },
    arrived: () => { state = 'ARRIVED'; return json(current()) },
    withdraw: () => noContent(),
    close: () => { state = 'CLOSED'; return json(detailJson({ state: 'CLOSED', disposition: 'TRANSPORTED' })) },
  })
  const h0 = handler
  handler = (url, init) => (url.includes('/cases/case-1') && !url.includes('/cases/case-1/') ? json(current()) : h0(url, init))
  renderView()
  fireEvent.click(await screen.findByRole('tab', { name: /Đang xử lý/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Mở ca ở [Giả lập] Phường Bến Nghé' }))
  await screen.findByRole('heading', { level: 2, name: 'Bà Nguyễn Thị Lan' })

  // Withdraw without a reason: nothing sent, the field says why.
  fireEvent.click(screen.getByRole('button', { name: 'Rút khỏi ca' }))
  const reason = screen.getByLabelText('Lý do rút khỏi ca (bắt buộc)')
  expect(reason).toHaveFocus()
  fireEvent.change(reason, { target: { value: '   ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận rút khỏi ca' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Hãy ghi lý do rút khỏi ca.')
  expect(posts()).toEqual([])
  fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
  expect(screen.getByRole('button', { name: 'Rút khỏi ca' })).toHaveFocus()

  fireEvent.click(screen.getByRole('button', { name: 'Xe đã xuất phát' }))
  await screen.findByText('Đã ghi: xe đã xuất phát.')
  fireEvent.click(await screen.findByRole('button', { name: 'Xe đã tới' }))
  await screen.findByText('Đã ghi: xe đã tới.')

  fireEvent.click(await screen.findByRole('button', { name: 'Đóng ca' }))
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đóng ca' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Hãy chọn một kết quả.')
  fireEvent.click(screen.getByRole('radio', { name: 'Đã chuyển viện' }))
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đóng ca' }))
  await screen.findByText('Đã đóng ca.')
  expect(posts()).toEqual([
    ['case-1/dispatch', {}],
    ['case-1/arrived', {}],
    ['case-1/close', { disposition: 'TRANSPORTED' }],
  ])
})

test('withdraw with a reason posts it; the case and its identity leave the screen', async () => {
  handler = backend({ mine: [summaryJson({ state: 'DISPATCHED' })] }, { 'case-1': detailJson({ state: 'DISPATCHED' }) }, { withdraw: () => noContent() })
  renderView()
  fireEvent.click(await screen.findByRole('tab', { name: /Đang xử lý/ }))
  fireEvent.click(await screen.findByRole('button', { name: /^Mở ca/ }))
  await screen.findByRole('heading', { level: 2, name: 'Bà Nguyễn Thị Lan' })
  fireEvent.click(screen.getByRole('button', { name: 'Rút khỏi ca' }))
  fireEvent.change(screen.getByLabelText('Lý do rút khỏi ca (bắt buộc)'), { target: { value: ' Xe hỏng ' } })
  handler = backend({ mine: [] }, {}, { withdraw: () => noContent() })
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận rút khỏi ca' }))
  await screen.findByText('Đã rút khỏi ca.')
  expect(posts()).toEqual([['case-1/withdraw', { reason: 'Xe hỏng' }]])
  expect(document.body.textContent).not.toMatch(IDENTITY)
})

test('a held case whose detail says identityVisible=false shows no identity, even if sent', async () => {
  handler = backend({ closed: [summaryJson({ state: 'CLOSED', closedAt: '2026-12-22T10:00:00Z' })] },
    { 'case-1': detailJson({ state: 'CLOSED' }, { identityVisible: false }) })
  renderView()
  fireEvent.click(await screen.findByRole('tab', { name: /Đã xong/ }))
  fireEvent.click(await screen.findByRole('button', { name: /^Mở ca/ }))
  expect(await screen.findByText('Ca đã đóng. Thông tin cá nhân không còn hiển thị.')).toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(IDENTITY)
})

test('an unknown state from a newer backend is shown neutrally, with no buttons, and the list still renders', async () => {
  handler = backend({ open: [summaryJson({ caseId: 'x', state: 'TELEPORTED', outcome: 'NEW_THING' }), summaryJson()] })
  renderView()
  expect(await screen.findByText('Trạng thái chưa rõ')).toBeInTheDocument()
  expect(screen.getByText('Lý do chưa rõ')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Nhận ca' })).toHaveLength(1)
})

test('network failure: old data stays, "Đang hiện dữ liệu cũ từ lúc …", buttons locked', async () => {
  handler = backend({ open: [summaryJson()] })
  renderView()
  await screen.findByRole('button', { name: 'Nhận ca' })
  handler = () => { throw new TypeError('offline') }
  fireEvent.click(screen.getByRole('tab', { name: /Đang xử lý/ }))
  fireEvent.click(screen.getByRole('tab', { name: /Chờ nhận/ }))
  expect(await screen.findByText(/^Đang hiện dữ liệu cũ từ lúc \d{2}:\d{2}:\d{2}\.$/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Nhận ca' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Từ chối' })).toBeDisabled()
  expect(screen.getByRole('heading', { name: '[Giả lập] Phường Bến Nghé' })).toBeInTheDocument()
})

test('401 on a poll ends the session (expired); 403 NOT_ORGANIZATION_MEMBER shows no-role', async () => {
  handler = () => json(errorJson(401, null), 401)
  const first = renderView()
  await waitFor(() => expect(first.onSignOut).toHaveBeenCalledWith(true))
  first.unmount()
  handler = () => json(errorJson(403, 'NOT_ORGANIZATION_MEMBER'), 403)
  const second = renderView()
  await waitFor(() => expect(second.onForbidden).toHaveBeenCalledTimes(1))
  expect(second.onSignOut).not.toHaveBeenCalled()
})

test('401 on an action ends the session', async () => {
  handler = backend({ open: [summaryJson()] }, {}, { accept: () => json(errorJson(401, null), 401) })
  const { onSignOut } = renderView()
  fireEvent.click(await screen.findByRole('button', { name: 'Nhận ca' }))
  await waitFor(() => expect(onSignOut).toHaveBeenCalledWith(true))
})

test('section tabs: arrow keys move between them', async () => {
  handler = backend({})
  renderView()
  const open = await screen.findByRole('tab', { name: /Chờ nhận/ })
  open.focus()
  await act(async () => { fireEvent.keyDown(open, { key: 'ArrowRight' }) })
  expect(screen.getByRole('tab', { name: /Đang xử lý/ })).toHaveFocus()
  expect(screen.getByRole('tab', { name: /Đang xử lý/ })).toHaveAttribute('aria-selected', 'true')
  expect(await screen.findByText('Bệnh viện chưa giữ ca nào.')).toBeInTheDocument()
})
