import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { SafetyPage } from '@/features/individual/safety/SafetyPage'

// Own file: the memory copy of the tokens lives in the module, and each test file gets fresh modules.

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const ME = { userId: 'u1', displayName: 'Cán bộ', organizations: [{ id: 'h1', type: 'HOSPITAL', name: '[Giả lập] Bệnh viện Thử', role: 'STAFF' }] }
const fetchMock = vi.fn((url: string) => Promise.resolve(
  url.endsWith('/auth/login') ? json({ data: { accessToken: 'tok-mem' } })
    : url.endsWith('/care/me') ? json(ME)
      : url.includes('/safety-incidents/watching') ? json([]) : json({}, 404),
))

const blocked = () => { throw new DOMException('blocked', 'SecurityError') }

beforeEach(() => {
  vi.stubEnv('VITE_INSIDESYNC_API_URL', '/insidesync-api')
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked, clear: blocked, key: blocked, length: 0 })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

test('sessionStorage unavailable: each role still works in memory, shared and signed out the same way', async () => {
  render(<SafetyPage />)
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'demo@demo.invalid' } })
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'pw' } })
  fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))
  expect(await screen.findByText('Chưa có cảnh báo nào được gửi cho bạn')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('radio', { name: 'Bệnh viện' }))
  expect(await screen.findByText('[Giả lập] Bệnh viện Thử')).toBeInTheDocument()
  expect(screen.getByText('Đang dùng chung một tài khoản cho nhiều vai trò.')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))
  expect(screen.getByRole('heading', { name: 'Đăng nhập tài khoản bệnh viện' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: 'Người thân' }))
  expect(screen.getByRole('heading', { name: 'Đăng nhập InsideSync' })).toBeInTheDocument()
})
