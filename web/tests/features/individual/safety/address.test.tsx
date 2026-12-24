import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { App } from '@/app/App'
import { isSafetyPath } from '@/config/insideSync'
import { allRoutes, tabsFor } from '@/domain/views'

const fetchMock = vi.fn(() => Promise.resolve(new Response('[]', { status: 200 })))

beforeEach(() => {
  vi.stubEnv('VITE_INSIDESYNC_API_URL', '/insidesync-api')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
  sessionStorage.clear()
  localStorage.clear()
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)

test.each(['/safety-call', '/safety-call/', '/safety-call?view=hospital'])('%s opens the page alone, without the demo around it', async (path) => {
  at(path)
  expect(await screen.findByRole('heading', { level: 1, name: 'Cuộc gọi an toàn' })).toBeInTheDocument()
  expect(document.querySelector('main[data-page="safety"]')).not.toBeNull()
  expect(document.querySelector('.topnav, #tabs, #pgTitle, #guide')).toBeNull()
  expect(document.body.textContent).not.toMatch(/Moza|Noa/)
  expect(fetchMock).not.toHaveBeenCalled()
})

test('the tab title and the language are Vietnamese there, and go back when it closes', () => {
  document.title = 'No One Alone Platform'
  document.documentElement.lang = 'en-GB'
  const { unmount } = at('/safety-call')
  expect(document.title).toBe('Cuộc gọi an toàn')
  expect(document.documentElement.lang).toBe('vi')
  unmount()
  expect(document.title).toBe('No One Alone Platform')
  expect(document.documentElement.lang).toBe('en-GB')
})

test('it opens in the saved theme and keeps a change', () => {
  localStorage.setItem('noa-theme', 'dark')
  at('/safety-call')
  expect(document.body).toHaveClass('night')
  fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang nền sáng' }))
  expect(document.body).not.toHaveClass('night')
  expect(localStorage.getItem('noa-theme')).toBe('light')
})

test('the demo has no tab, route or link to it', async () => {
  expect(tabsFor('individual', 'family').map((t) => t.id)).toEqual(['health', 'record'])
  expect(allRoutes().some((r) => r.page === 'safety')).toBe(false)
  at('/hospital/overview')
  await screen.findByText('Overview · Corniche Stroke Centre', { selector: '#pgTitle' })
  expect(screen.queryByText('Cuộc gọi an toàn')).toBeNull()
})

test('only the exact address opens it, and only when the InsideSync address is set', async () => {
  for (const path of ['/', '/safety', '/safety-calls', '/safety-call/x', '/individual/safety-call']) expect(isSafetyPath(path)).toBe(false)
  vi.stubEnv('VITE_INSIDESYNC_API_URL', '')
  expect(isSafetyPath('/safety-call')).toBe(false)
  at('/safety-call')
  expect(await screen.findByText('Page not found')).toBeInTheDocument()
})
