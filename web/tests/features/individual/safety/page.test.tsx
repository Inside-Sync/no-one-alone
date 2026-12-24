import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { TOKEN_KEY } from '@/features/individual/safety/api'
import { SafetyPage } from '@/features/individual/safety/SafetyPage'
import type { WatchedIncident } from '@/features/individual/safety/types'
import { incident, noPlace } from './fixtures'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Route = (url: string, init: RequestInit) => Response | Promise<Response>
let route: Route
const fetchMock = vi.fn((url: string, init: RequestInit) => Promise.resolve(route(url, init)))

const watching = (list: WatchedIncident[]): Route => (url) => (url.includes('/safety-incidents/watching') ? json(list) : json({}, 404))
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')

beforeEach(() => {
  vi.stubEnv('VITE_INSIDESYNC_API_URL', '/insidesync-api')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
  sessionStorage.clear()
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

const signedIn = () => sessionStorage.setItem(TOKEN_KEY, 'tok')

test('signed out: the sign-in form, in Vietnamese, on a lang=vi ltr root', () => {
  render(<SafetyPage />)
  const main = document.querySelector('main[data-page="safety"]')!
  expect(main).toHaveAttribute('lang', 'vi')
  expect(main).toHaveAttribute('dir', 'ltr')
  expect(screen.getByRole('heading', { name: 'Đăng nhập InsideSync' })).toBeInTheDocument()
  expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email')
  expect(screen.getByLabelText('Mật khẩu')).toHaveAttribute('type', 'password')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('a wrong password says so; a good one stores the token in sessionStorage and starts watching', async () => {
  route = (url) => (url.endsWith('/auth/login') ? json({ message: 'bad' }, 401) : json([]))
  render(<SafetyPage />)
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.vn' } })
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'pw' } })
  fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Email hoặc mật khẩu chưa đúng.')
  route = (url) => (url.endsWith('/auth/login') ? json({ success: true, data: { accessToken: 'tok-1' } }) : json([]))
  fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))
  expect(await screen.findByText('Chưa có cảnh báo nào được gửi cho bạn')).toBeInTheDocument()
  expect(sessionStorage.getItem(TOKEN_KEY)).toBe('tok-1')
  expect(screen.getByText(/^Kiểm tra lần cuối lúc \d\d:\d\d:\d\d$/, { selector: '.sf-checked' })).toBeInTheDocument()
})

test('a RED_FLAG alert with a location: who, why, the four answers, 115 and the map link', async () => {
  signedIn()
  route = watching([incident()])
  render(<SafetyPage />)
  const card = (await screen.findByRole('heading', { name: 'Bà Lan' })).closest('article')!
  const c = within(card)
  expect(c.getByText('Cần giúp')).toBeInTheDocument()
  expect(c.getByText('Báo có dấu hiệu nguy hiểm trong cuộc gọi')).toBeInTheDocument()
  expect(c.getAllByRole('group', { name: 'Trả lời cảnh báo' })[0]).toBeInTheDocument()
  expect(c.getAllByRole('button').map((b) => b.textContent)).toEqual(['Tôi đang tới', 'Tôi đã tới nơi', 'Tôi không tới được', 'Đã kiểm tra, mọi việc ổn'])
  expect(c.getByRole('link', { name: /Gọi 115/ })).toHaveAttribute('href', 'tel:115')
  expect(c.getByText('12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh')).toBeInTheDocument()
  expect(c.getByText(/sai số khoảng 18 m/)).toBeInTheDocument()
  expect(c.getAllByRole('link', { name: 'Mở trong Google Maps' })[0]).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=10.7771,106.7012')
})

test('no location: says it was not shared, no map link', async () => {
  signedIn()
  route = watching([noPlace()])
  render(<SafetyPage />)
  expect(await screen.findByText('Không có vị trí được chia sẻ')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Mở trong Google Maps' })).toBeNull()
  expect(screen.getByRole('link', { name: /Gọi 115/ })).toBeInTheDocument()
})

test('on my way: the answer is shown only after the server confirms, then the next buttons', async () => {
  signedIn()
  let release!: () => void
  route = (url) => url.includes('/safety-incidents/watching')
    ? json([incident()])
    : new Promise<Response>((res) => { release = () => res(json({ incidentId: 'inc-1', status: 'ACKNOWLEDGED', closeReason: null, myResponse: 'ON_MY_WAY' })) })
  render(<SafetyPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Tôi đang tới' }))
  expect(screen.getByRole('button', { name: 'Đang gửi…' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Tôi đã tới nơi' })).toBeDisabled()
  expect(screen.queryByText('Bạn đã báo: đang tới')).toBeNull()
  await act(async () => { release() })
  expect(await screen.findByText('Bạn đã báo: đang tới')).toBeInTheDocument()
  expect(screen.getByText('Đã có người đang tới')).toBeInTheDocument()
  const group = screen.getByRole('group', { name: 'Trả lời cảnh báo' })
  expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Tôi đã tới nơi', 'Tôi không tới được', 'Đã kiểm tra, mọi việc ổn'])
  expect(JSON.parse(String(posts()[0][1].body))).toEqual({ response: 'ON_MY_WAY' })
})

test('"Đã kiểm tra, mọi việc ổn" asks first; "Chưa, để mở" sends nothing; confirming sends RESOLVED', async () => {
  signedIn()
  route = (url) => url.includes('/safety-incidents/watching')
    ? json([incident()])
    : json({ incidentId: 'inc-1', status: 'CLOSED', closeReason: 'HELPER_RESOLVED', myResponse: 'RESOLVED' })
  render(<SafetyPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Đã kiểm tra, mọi việc ổn' }))
  expect(screen.getByRole('group', { name: 'Đóng cảnh báo cho mọi người?' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Đóng cảnh báo' })).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Chưa, để mở' }))
  expect(posts()).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: 'Đã kiểm tra, mọi việc ổn' }))
  fireEvent.click(screen.getByRole('button', { name: 'Đóng cảnh báo' }))
  expect(await screen.findByText(/^Bạn đã đóng cảnh báo này lúc/)).toBeInTheDocument()
  expect(JSON.parse(String(posts()[0][1].body))).toEqual({ response: 'RESOLVED' })
  fireEvent.click(screen.getByRole('button', { name: 'Ẩn cảnh báo đã đóng của Bà Lan' }))
  expect(screen.queryByText(/^Bạn đã đóng cảnh báo này lúc/)).toBeNull()
})

test('a failed answer is shown and can be retried', async () => {
  signedIn()
  let fail = true
  route = (url) => url.includes('/safety-incidents/watching')
    ? json([incident()])
    : fail ? json({}, 500) : json({ incidentId: 'inc-1', status: 'ON_SCENE', closeReason: null, myResponse: 'ARRIVED' })
  render(<SafetyPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Tôi đã tới nơi' }))
  expect(await screen.findByText('Chưa gửi được. Hãy bấm lại.')).toBeInTheDocument()
  fail = false
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(await screen.findByText('Bạn đã báo: đã tới nơi')).toBeInTheDocument()
  expect(screen.queryByText('Chưa gửi được. Hãy bấm lại.')).toBeNull()
})

test('backend unreachable: says the data is stale and keeps trying', async () => {
  signedIn()
  route = () => { throw new TypeError('Failed to fetch') }
  render(<SafetyPage />)
  expect(await screen.findByText('Không kết nối được InsideSync')).toBeInTheDocument()
  expect(screen.getByText('Chưa tải được dữ liệu lần nào. Đang thử lại…')).toBeInTheDocument()
})

test('401 while watching: back to the sign-in form with a clear message, token gone', async () => {
  signedIn()
  route = () => json({}, 401)
  render(<SafetyPage />)
  expect(await screen.findByText('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')).toBeInTheDocument()
  expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull()
})

test('sign out clears the token', async () => {
  signedIn()
  route = watching([])
  render(<SafetyPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }))
  expect(screen.getByRole('heading', { name: 'Đăng nhập InsideSync' })).toBeInTheDocument()
  expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull()
})
