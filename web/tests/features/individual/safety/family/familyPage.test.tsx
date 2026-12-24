import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { TOKEN_KEY } from '@/features/individual/safety/api'
import { DISMISSED_KEY } from '@/features/individual/safety/family/dismissedClosed'
import { SafetyPage } from '@/features/individual/safety/SafetyPage'
import { MEDICAL_STATUSES, type MedicalView, type WatchedIncident } from '@/features/individual/safety/types'
import { helper, medical, phase2 } from './familyFixtures'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Route = (url: string, init: RequestInit) => Response | Promise<Response>
let route: Route
const fetchMock = vi.fn((url: string, init: RequestInit) => Promise.resolve(route(url, init)))
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')
const postTo = (path: string) => posts().filter(([url]) => url.endsWith(path))

/** The watch list answers `list`; POSTs answer `onPost`. */
const backend = (list: () => WatchedIncident[], onPost: Route = () => json({}, 404)): Route => (url, init) =>
  url.includes('/safety-incidents/watching') ? json(list()) : onPost(url, init)

beforeEach(() => {
  vi.stubEnv('VITE_INSIDESYNC_API_URL', '/insidesync-api')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
  sessionStorage.clear()
  sessionStorage.setItem(TOKEN_KEY, 'tok')
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

/** A server instant some minutes before the real clock (the page uses the real clock for closed cards). */
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

const card = async () => (await screen.findByRole('heading', { name: 'Bà Lan' })).closest('article')!

test('an older backend (no medical, no helpers): no hospital block, no helpers list, 115 still there', async () => {
  route = backend(() => [phase2({ helpers: null, medical: null })])
  render(<SafetyPage />)
  const c = within(await card())
  expect(c.queryByRole('heading', { name: 'Bệnh viện' })).toBeNull()
  expect(c.queryByRole('heading', { name: 'Người trong Vòng sức khỏe' })).toBeNull()
  expect(c.queryByRole('button', { name: 'Báo bệnh viện' })).toBeNull()
  expect(c.getByRole('link', { name: /Gọi 115/ })).toHaveAttribute('href', 'tel:115')
})

describe('the 115 button is on every open card, in every state', () => {
  const states: [string, Partial<MedicalView>][] = [
    ...MEDICAL_STATUSES.map((s): [string, Partial<MedicalView>] => [s, { status: s }]),
    ['unknown status', { status: null }],
    ['prompt115 with unknown reason', { status: null, prompt115: true, prompt115Reason: null }],
  ]
  test.each(states)('%s', async (_name, over) => {
    route = backend(() => [phase2({ medical: medical(over), status: null })])
    render(<SafetyPage />)
    const c = within(await card())
    expect(c.getByRole('link', { name: /Gọi 115/ })).toHaveAttribute('href', 'tel:115')
    expect(c.queryByText(/mọi việc ổn\./)).toBeNull()
  })
})

test('"Gọi 115" posts emergency-called and the tel: link still opens when that post fails (offline)', async () => {
  route = backend(() => [phase2()], (url) => {
    if (url.endsWith('/emergency-called')) throw new TypeError('Failed to fetch')
    return json({}, 404)
  })
  render(<SafetyPage />)
  const link = within(await card()).getByRole('link', { name: /Gọi 115/ })
  // The last listener (window) sees whether the page's handler blocked the link; it then stops jsdom's navigation.
  let blockedByPage: boolean | null = null
  const handleWindowClick = (e: Event) => { blockedByPage = e.defaultPrevented; e.preventDefault() }
  window.addEventListener('click', handleWindowClick)
  fireEvent.click(link)
  window.removeEventListener('click', handleWindowClick)
  expect(blockedByPage).toBe(false)
  expect(postTo('/safety-incidents/inc-1/emergency-called')).toHaveLength(1)
  expect(await screen.findByText(/Chưa ghi lại được trên InsideSync là bạn đã bấm gọi 115/)).toBeInTheDocument()
  expect(link).toHaveAttribute('href', 'tel:115')
})

test('alert with nobody coming: says so, lists who answered what', async () => {
  route = backend(() => [phase2({
    helpers: [helper({ isMe: true, displayName: 'Tôi' }), helper({ displayName: 'Anh Tú', response: 'CANNOT', respondedAt: '2026-12-23T14:34:00Z' })],
    medical: medical({ canRequestHospital: true }),
  })])
  render(<SafetyPage />)
  const c = within(await card())
  expect(c.getByText('Chưa có ai đang tới.')).toBeInTheDocument()
  const list = within(within(c.getByRole('region', { name: 'Người trong Vòng sức khỏe' })).getByRole('list'))
  expect(list.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['BạnChưa trả lời', 'Anh TúKhông tới được lúc 21:34'])
})

test('red 115 strip by the 115 button, with the reason, and the card stands out', async () => {
  route = backend(() => [phase2({ status: 'ACKNOWLEDGED', medical: medical({ status: 'REQUESTED', prompt115: true, prompt115Reason: 'NO_ACCEPT_YET' }) })])
  render(<SafetyPage />)
  const article = await card()
  const strip = within(article).getByText('Chưa bệnh viện nào nhận. Hãy gọi 115 ngay. Yêu cầu vẫn đang mở.')
  const link = within(article).getByRole('link', { name: /Gọi 115/ })
  expect(strip.closest('.fm-115')).toBe(link.closest('.fm-115'))
  expect(link.getAttribute('aria-describedby')).toContain(strip.id)
  expect(article).toHaveClass('is-urgent')
})

test('"Báo bệnh viện" asks first (Escape steps back, focus returns), then posts and shows the state', async () => {
  route = backend(() => [phase2({ status: 'ON_SCENE', myResponse: 'ARRIVED', medical: medical({ canRequestHospital: true }) })], (url) =>
    url.endsWith('/hospital-request') ? json({ ...medical({ status: 'REQUESTED', requestedAt: '2026-12-23T14:41:00Z' }) }) : json({}, 404))
  render(<SafetyPage />)
  const c = within(await card())
  const open = c.getByRole('button', { name: 'Báo bệnh viện' })
  fireEvent.click(open)
  const dialog = c.getByRole('alertdialog', { name: 'Báo bệnh viện?' })
  expect(dialog).toHaveAccessibleDescription(/Bệnh viện nhận ca sẽ thấy tên, địa chỉ và số điện thoại của Bà Lan/)
  expect(within(dialog).getByRole('button', { name: 'Gửi yêu cầu' })).toHaveFocus()
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(c.queryByRole('alertdialog')).toBeNull()
  expect(c.getByRole('button', { name: 'Báo bệnh viện' })).toHaveFocus()
  expect(postTo('/hospital-request')).toHaveLength(0)

  fireEvent.click(c.getByRole('button', { name: 'Báo bệnh viện' }))
  fireEvent.click(c.getByRole('button', { name: 'Gửi yêu cầu' }))
  expect(await c.findByText('Đã gửi yêu cầu. Đang chờ bệnh viện nhận.')).toBeInTheDocument()
  expect(JSON.parse(String(postTo('/hospital-request')[0][1].body))).toEqual({ reason: 'ON_SCENE_ASSESSMENT' })
  expect(c.getByText('21:41')).toBeInTheDocument()
})

test('409 HOSPITAL_REQUEST_NOT_ALLOWED is said with its reason, not as a generic failure', async () => {
  route = backend(() => [phase2({ medical: medical({ canRequestHospital: true }) })], () =>
    json({ success: false, errorCode: 'HOSPITAL_REQUEST_NOT_ALLOWED', status: 409, errors: { reason: 'NOT_ON_SCENE' } }, 409))
  render(<SafetyPage />)
  const c = within(await card())
  fireEvent.click(c.getByRole('button', { name: 'Báo bệnh viện' }))
  fireEvent.click(c.getByRole('button', { name: 'Gửi yêu cầu' }))
  expect(await c.findByRole('alert')).toHaveTextContent('Đã có người đang tới. Người đã tới nơi mới báo được bệnh viện. Nếu nguy cấp, hãy gọi 115.')
})

test('409 HOSPITAL_SHARING_NOT_CONSENTED is said as missing consent', async () => {
  route = backend(() => [phase2({ medical: medical({ canRequestHospital: true }) })], () =>
    json({ success: false, errorCode: 'HOSPITAL_SHARING_NOT_CONSENTED', status: 409, errors: null }, 409))
  render(<SafetyPage />)
  const c = within(await card())
  fireEvent.click(c.getByRole('button', { name: 'Báo bệnh viện' }))
  fireEvent.click(c.getByRole('button', { name: 'Gửi yêu cầu' }))
  expect(await c.findByRole('alert')).toHaveTextContent('Bà Lan chưa đồng ý chia sẻ với bệnh viện. Nếu nguy cấp, hãy gọi 115.')
})

test('vehicle dispatched: hospital name, times, call the hospital; cancel is a destructive step with a reason', async () => {
  const dispatched = medical({
    status: 'DISPATCHED', canCancel: true, hospital: { name: 'Bệnh viện Thử', phone: '028 1234 5678' },
    requestedAt: '2026-12-23T14:33:00Z', acceptedAt: '2026-12-23T14:35:00Z', dispatchedAt: '2026-12-23T14:37:00Z',
  })
  route = backend(() => [phase2({ status: 'ON_SCENE', medical: dispatched })], (url) =>
    url.endsWith('/hospital-request/cancel') ? json(medical({ status: 'NONE' })) : json({}, 404))
  render(<SafetyPage />)
  const c = within(await card())
  expect(c.getByText('Xe của Bệnh viện Thử đã xuất phát lúc 21:37.')).toBeInTheDocument()
  expect(c.getByRole('link', { name: /Gọi Bệnh viện Thử/ })).toHaveAttribute('href', 'tel:02812345678')
  fireEvent.click(c.getByRole('button', { name: 'Huỷ yêu cầu bệnh viện' }))
  const dialog = c.getByRole('alertdialog', { name: 'Huỷ yêu cầu bệnh viện?' })
  expect(dialog).toHaveAccessibleDescription('Bệnh viện Thử đang xử lý ca này. Huỷ yêu cầu sẽ huỷ xe của bệnh viện. Bạn chắc chứ?')
  // Destructive: the safe choice has focus.
  expect(within(dialog).getByRole('button', { name: 'Không huỷ' })).toHaveFocus()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Không huỷ' }))
  expect(postTo('/cancel')).toHaveLength(0)
  expect(c.getByRole('button', { name: 'Huỷ yêu cầu bệnh viện' })).toHaveFocus()
  fireEvent.click(c.getByRole('button', { name: 'Huỷ yêu cầu bệnh viện' }))
  fireEvent.click(c.getByRole('button', { name: 'Huỷ yêu cầu: Xe 115 đã tới' }))
  await act(async () => {})
  expect(JSON.parse(String(postTo('/hospital-request/cancel')[0][1].body))).toEqual({ reason: 'EMERGENCY_115_ARRIVED' })
})

test('closing while a hospital holds the case: a destructive step naming it, then RESOLVED with cancelHospital', async () => {
  route = backend(() => [phase2({ status: 'ON_SCENE', myResponse: 'ARRIVED', medical: medical({ status: 'ACCEPTED', hospital: { name: 'Bệnh viện Thử', phone: null } }) })], (url) =>
    url.endsWith('/helper-response') ? json({ incidentId: 'inc-1', status: 'CLOSED', closeReason: 'HELPER_RESOLVED', myResponse: 'RESOLVED' }) : json({}, 404))
  render(<SafetyPage />)
  const c = within(await card())
  fireEvent.click(c.getByRole('button', { name: 'Đã kiểm tra, mọi việc ổn' }))
  const dialog = c.getByRole('alertdialog', { name: 'Đóng cảnh báo và huỷ bệnh viện?' })
  expect(dialog).toHaveAccessibleDescription('Bệnh viện Thử đang xử lý ca này. Đóng cảnh báo sẽ huỷ xe của bệnh viện. Bạn chắc chứ?')
  expect(within(dialog).getByRole('button', { name: 'Chưa, để mở' })).toHaveFocus()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng cảnh báo, huỷ bệnh viện' }))
  expect(await screen.findByText(/^Bạn đã đóng cảnh báo này lúc .*Yêu cầu bệnh viện đã được huỷ\.$/)).toBeInTheDocument()
  expect(JSON.parse(String(postTo('/helper-response')[0][1].body))).toEqual({ response: 'RESOLVED', cancelHospital: true })
})

test('canResolve = false: no "mọi việc ổn" button, and a sentence says why', async () => {
  route = backend(() => [phase2({ status: 'ON_SCENE', myResponse: 'ON_MY_WAY', canResolve: false })])
  render(<SafetyPage />)
  const c = within(await card())
  expect(c.queryByRole('button', { name: 'Đã kiểm tra, mọi việc ổn' })).toBeNull()
  expect(c.getByText('Đã có người tới nơi. Người đó sẽ xác nhận khi mọi việc ổn.')).toBeInTheDocument()
})

test('the wearer says they are fine: the alert stays open and says who decides', async () => {
  route = backend(() => [phase2({ wearerSaysOkAt: '2026-12-23T14:42:00Z', wearerPhone: '0901 234 567' })])
  render(<SafetyPage />)
  const c = within(await card())
  expect(c.getByText('Bà Lan vừa báo là đã ổn lúc 21:42. Cảnh báo vẫn mở: người đã tới nơi hoặc bệnh viện sẽ quyết định.')).toBeInTheDocument()
  expect(c.getByRole('link', { name: /Gọi Bà Lan/ })).toHaveAttribute('href', 'tel:0901234567')
})

test('closed by the hospital: a closed card with the real reason; dismissed, it does not come back after a reload', async () => {
  const closedOne = phase2({
    status: 'CLOSED', closeReason: 'HOSPITAL_HANDLED', closedAt: minutesAgo(5),
    medical: medical({ status: 'ARRIVED', hospital: { name: 'Bệnh viện Thử', phone: null } }),
  })
  route = backend(() => [closedOne])
  const { unmount } = render(<SafetyPage />)
  expect(await screen.findByText(/^Bệnh viện Thử đã đóng ca lúc \d\d:\d\d:\d\d\.$/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Gọi 115/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Ẩn cảnh báo đã đóng của Bà Lan' }))
  expect(JSON.parse(sessionStorage.getItem(DISMISSED_KEY) ?? '[]')).toEqual(['inc-1'])
  unmount()

  render(<SafetyPage />)
  expect(await screen.findByText('Chưa có cảnh báo nào được gửi cho bạn')).toBeInTheDocument()
  expect(screen.queryByText(/đã đóng ca/)).toBeNull()
})

test('an unknown close reason reads neutrally', async () => {
  route = backend(() => [phase2({ status: 'CLOSED', closeReason: null, closedAt: minutesAgo(5) })])
  render(<SafetyPage />)
  expect(await screen.findByText(/^Cảnh báo này đã đóng lúc \d\d:\d\d:\d\d\.$/)).toBeInTheDocument()
})

test('someone looking on (not alerted) sees who and the hospital block but no answers, and a 115 press posts nothing', async () => {
  route = backend(() => [phase2({
    helpers: [helper({ displayName: 'Anh Tú' })], myResponse: null, canResolve: false,
    medical: medical({ canRequestHospital: false, cannotRequestReason: null, canCancel: false }),
  })])
  render(<SafetyPage />)
  const c = within(await card())
  expect(c.getByText('Anh Tú')).toBeInTheDocument()
  expect(c.getByRole('heading', { name: 'Bệnh viện' })).toBeInTheDocument()
  for (const name of [/Tôi đang tới/, /Tôi đã tới nơi/, /Tôi không tới được/, /mọi việc ổn/, 'Báo bệnh viện']) {
    expect(c.queryByRole('button', { name })).toBeNull()
  }
  const stopNavigation = (e: Event) => e.preventDefault()
  window.addEventListener('click', stopNavigation)
  fireEvent.click(c.getByRole('link', { name: /Gọi 115/ }))
  window.removeEventListener('click', stopNavigation)
  expect(posts()).toHaveLength(0)
})
