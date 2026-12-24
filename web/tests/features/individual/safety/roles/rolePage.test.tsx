import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { RoleGate, type RoleViewProps } from '@/features/individual/safety/roles/RoleGate'
import { TOKEN_KEYS } from '@/features/individual/safety/roles/roleSession'
import { SafetyPage } from '@/features/individual/safety/SafetyPage'
import { createCareApi } from '@/features/individual/safety/shared/careApi'
import { CareApiError } from '@/features/individual/safety/shared/http'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Route = (url: string, init: RequestInit) => Response | Promise<Response>
let route: Route
const fetchMock = vi.fn((url: string, init: RequestInit) => Promise.resolve(route(url, init)))
const urls = () => fetchMock.mock.calls.map(([url]) => url)

const HOSPITAL = { id: 'h1', type: 'HOSPITAL', name: '[Giả lập] Bệnh viện Thử', role: 'STAFF' }
const GOVERNMENT = { id: 'g1', type: 'GOVERNMENT', name: '[Giả lập] Sở Y tế Thử', role: 'STAFF' }
const meWith = (...organizations: unknown[]) => ({ userId: 'u1', displayName: 'Cán bộ', organizations })

/** `/care/me` answers `me`; the watch list is empty; anything else is 404. */
const backend = (me: unknown): Route => (url) => {
  if (url.endsWith('/care/me')) return json(me)
  if (url.includes('/safety-incidents/watching')) return json([])
  return json({}, 404)
}

const at = (search: string) => window.history.replaceState(null, '', `/safety-call${search}`)

beforeEach(() => {
  vi.stubEnv('VITE_INSIDESYNC_API_URL', '/insidesync-api')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
  sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

describe('role from the URL', () => {
  test('?view=hospital opens the hospital sign-in; nothing is fetched before sign-in', () => {
    at('?view=hospital')
    render(<SafetyPage />)
    expect(screen.getByRole('heading', { name: 'Đăng nhập tài khoản bệnh viện' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Bệnh viện' })).toBeChecked()
    expect(document.querySelector('main[data-page="safety"]')).toHaveAttribute('data-role', 'hospital')
    expect(fetchMock).not.toHaveBeenCalled()
  })
  test('?view=government opens the government sign-in', () => {
    at('?view=government')
    render(<SafetyPage />)
    expect(screen.getByRole('heading', { name: 'Đăng nhập tài khoản cơ quan nhà nước' })).toBeInTheDocument()
  })
  test('an unknown value opens family', () => {
    at('?view=admin')
    render(<SafetyPage />)
    expect(screen.getByRole('heading', { name: 'Đăng nhập InsideSync' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Người thân' })).toBeChecked()
  })
})

describe('role switch', () => {
  test('a named group of three radios in Vietnamese, the current one checked and read out', () => {
    render(<SafetyPage />)
    const group = screen.getByRole('group', { name: 'Xem với vai trò' })
    const radios = within(group).getAllByRole('radio')
    expect(radios.map((r) => r.closest('label')!.textContent)).toEqual(['Người thân', 'Bệnh viện', 'Cơ quan nhà nước'])
    expect(radios.map((r) => (r as HTMLInputElement).checked)).toEqual([true, false, false])
    // Native radios: one tab stop, arrow keys move the choice; all share one name.
    expect(new Set(radios.map((r) => (r as HTMLInputElement).name)).size).toBe(1)
    expect(within(group).getByRole('status')).toHaveTextContent('Đang xem với vai trò Người thân')
  })

  test('switching writes ?view= and keeps every other role signed in (three keys)', async () => {
    sessionStorage.setItem(TOKEN_KEYS.family, 'tok-family')
    sessionStorage.setItem(TOKEN_KEYS.government, 'tok-gov')
    route = backend(meWith(HOSPITAL))
    render(<SafetyPage />)
    expect(await screen.findByText('Chưa có cảnh báo nào được gửi cho bạn')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Bệnh viện' }))
    expect(window.location.search).toBe('?view=hospital')
    expect(screen.getByText('Đang xem với vai trò Bệnh viện')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Đăng nhập tài khoản bệnh viện' })).toBeInTheDocument()

    // Sign in as hospital: its own key; family and government untouched.
    route = (url) => (url.endsWith('/auth/login') ? json({ data: { accessToken: 'tok-hosp' } }) : backend(meWith(HOSPITAL))(url, {}))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'bv@demo.invalid' } })
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'pw' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))
    expect(await screen.findByText('[Giả lập] Bệnh viện Thử')).toBeInTheDocument()
    expect(sessionStorage.getItem(TOKEN_KEYS.hospital)).toBe('tok-hosp')
    expect(sessionStorage.getItem(TOKEN_KEYS.family)).toBe('tok-family')
    expect(sessionStorage.getItem(TOKEN_KEYS.government)).toBe('tok-gov')

    // Back to family: still signed in, no new sign-in.
    fireEvent.click(screen.getByRole('radio', { name: 'Người thân' }))
    expect(window.location.search).toBe('?view=family')
    expect(await screen.findByText('Chưa có cảnh báo nào được gửi cho bạn')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Đăng nhập InsideSync' })).toBeNull()

    // Signing out of hospital clears only the hospital key.
    fireEvent.click(screen.getByRole('radio', { name: 'Bệnh viện' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }))
    expect(sessionStorage.getItem(TOKEN_KEYS.hospital)).toBeNull()
    expect(sessionStorage.getItem(TOKEN_KEYS.family)).toBe('tok-family')
    expect(sessionStorage.getItem(TOKEN_KEYS.government)).toBe('tok-gov')
  })

  test('only the role on screen talks to the backend', async () => {
    sessionStorage.setItem(TOKEN_KEYS.family, 'tok-family')
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok-hosp')
    at('?view=hospital')
    route = backend(meWith(HOSPITAL))
    render(<SafetyPage />)
    await screen.findByText('[Giả lập] Bệnh viện Thử')
    expect(urls().some((u) => u.includes('/safety-incidents/'))).toBe(false)
    const [, init] = fetchMock.mock.calls.find(([u]) => u.endsWith('/care/me'))!
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok-hosp')
  })
})

describe('membership gate', () => {
  test.each([
    ['hospital', 'Tài khoản này không thuộc bệnh viện nào trong hệ thống. Không có ca nào được hiển thị.', '/care/hospital'],
    ['government', 'Tài khoản này không thuộc cơ quan nào trong hệ thống. Không có số liệu nào được hiển thị.', '/care/government'],
  ] as const)('%s: no organization of that type -> NoRoleCard and no request to its endpoints', async (role, text, prefix) => {
    sessionStorage.setItem(TOKEN_KEYS[role], 'tok')
    at(`?view=${role}`)
    // A member of the other type only: still no role here.
    route = backend(meWith(role === 'hospital' ? GOVERNMENT : HOSPITAL))
    render(<SafetyPage />)
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(urls()).toEqual(['/insidesync-api/care/me'])
    expect(urls().some((u) => u.includes(prefix))).toBe(false)
    // The card offers another account for this role only (it was "Đăng xuất" while each role had its own session).
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập tài khoản khác' }))
    expect(sessionStorage.getItem(TOKEN_KEYS[role])).toBeNull()
    expect(screen.getByRole('heading', { name: role === 'hospital' ? 'Đăng nhập tài khoản bệnh viện' : 'Đăng nhập tài khoản cơ quan nhà nước' })).toBeInTheDocument()
  })

  test('government member: the view gets its organization', async () => {
    sessionStorage.setItem(TOKEN_KEYS.government, 'tok')
    at('?view=government')
    route = backend(meWith(HOSPITAL, GOVERNMENT))
    render(<SafetyPage />)
    expect(await screen.findByText('[Giả lập] Sở Y tế Thử')).toBeInTheDocument()
  })

  test('401 on /care/me: back to the sign-in form, session expired, token gone', async () => {
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok')
    at('?view=hospital')
    route = () => json({}, 401)
    render(<SafetyPage />)
    expect(await screen.findByText('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')).toBeInTheDocument()
    expect(sessionStorage.getItem(TOKEN_KEYS.hospital)).toBeNull()
  })

  test('network failure on /care/me: says so, retry works, no view meanwhile', async () => {
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok')
    at('?view=hospital')
    route = () => { throw new TypeError('offline') }
    render(<SafetyPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được InsideSync')
    route = backend(meWith(HOSPITAL))
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('[Giả lập] Bệnh viện Thử')).toBeInTheDocument()
  })

  test('a view that gets 403 NOT_ORGANIZATION_MEMBER calls onForbidden and the gate shows NoRoleCard', async () => {
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok')
    route = backend(meWith(HOSPITAL))
    let seen: RoleViewProps | null = null
    function FakeView(props: RoleViewProps) {
      seen = props
      return <p>fake view</p>
    }
    render(<RoleGate role="hospital" api={createCareApi('/insidesync-api')} view={FakeView} />)
    expect(await screen.findByText('fake view')).toBeInTheDocument()
    expect(seen!.token).toBe('tok')
    expect(seen!.organization).toEqual(HOSPITAL)
    await expect(seen!.api.request('/care/hospital/cases', { token: seen!.token, parse: (b) => b })).rejects.toBeInstanceOf(CareApiError)
    act(() => { seen!.onForbidden() })
    expect(screen.getByText('Tài khoản này không thuộc bệnh viện nào trong hệ thống. Không có ca nào được hiển thị.')).toBeInTheDocument()
    expect(screen.queryByText('fake view')).toBeNull()
  })
})

describe('one account for several roles', () => {
  const NOTE = 'Đang dùng chung một tài khoản cho nhiều vai trò.'
  const USE_OTHER = 'Dùng tài khoản khác cho vai trò này'
  const stored = () => ({
    family: sessionStorage.getItem(TOKEN_KEYS.family),
    hospital: sessionStorage.getItem(TOKEN_KEYS.hospital),
    government: sessionStorage.getItem(TOKEN_KEYS.government),
  })
  /** Login answers `token`; `/care/me` answers `me`; the watch list is empty. */
  const withLogin = (token: string, me: unknown): Route => (url, init) =>
    (url.endsWith('/auth/login') ? json({ data: { accessToken: token } }) : backend(me)(url, init))
  const signIn = () => {
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'demo@demo.invalid' } })
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'pw' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))
  }
  const bearerOfLastMe = () => {
    const call = fetchMock.mock.calls.filter(([u]) => u.endsWith('/care/me')).at(-1)!
    return (call[1].headers as Record<string, string>).Authorization
  }

  test('one sign-in opens all three roles; each organization role still asks /care/me', async () => {
    route = withLogin('tok-all', meWith(HOSPITAL, GOVERNMENT))
    render(<SafetyPage />)
    signIn()
    expect(await screen.findByText('Chưa có cảnh báo nào được gửi cho bạn')).toBeInTheDocument()
    expect(stored()).toEqual({ family: 'tok-all', hospital: 'tok-all', government: 'tok-all' })
    expect(screen.getByText(NOTE)).toBeInTheDocument()
    expect(urls().some((u) => u.endsWith('/care/me'))).toBe(false)

    fireEvent.click(screen.getByRole('radio', { name: 'Bệnh viện' }))
    expect(await screen.findByText('[Giả lập] Bệnh viện Thử')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Đăng nhập tài khoản bệnh viện' })).toBeNull()
    expect(bearerOfLastMe()).toBe('Bearer tok-all')
    expect(screen.getByText(NOTE)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Cơ quan nhà nước' }))
    expect(await screen.findByText('[Giả lập] Sở Y tế Thử')).toBeInTheDocument()
    expect(screen.getByText(NOTE)).toBeInTheDocument()
  })

  test('a role with its own token keeps it; a role with its own account shows no shared line', async () => {
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok-hosp')
    route = withLogin('tok-all', meWith(HOSPITAL))
    render(<SafetyPage />)
    signIn()
    expect(await screen.findByText('Chưa có cảnh báo nào được gửi cho bạn')).toBeInTheDocument()
    expect(stored()).toEqual({ family: 'tok-all', hospital: 'tok-hosp', government: 'tok-all' })

    fireEvent.click(screen.getByRole('radio', { name: 'Bệnh viện' }))
    expect(await screen.findByText('[Giả lập] Bệnh viện Thử')).toBeInTheDocument()
    expect(bearerOfLastMe()).toBe('Bearer tok-hosp')
    expect(screen.queryByText(NOTE)).toBeNull()
  })

  test('"Đăng xuất" ends every role with the same token; a role with another token stays signed in', async () => {
    sessionStorage.setItem(TOKEN_KEYS.family, 'tok-a')
    sessionStorage.setItem(TOKEN_KEYS.government, 'tok-a')
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok-b')
    route = backend(meWith(HOSPITAL))
    render(<SafetyPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }))
    expect(screen.getByRole('heading', { name: 'Đăng nhập InsideSync' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(stored()).toEqual({ family: null, hospital: 'tok-b', government: null })

    fireEvent.click(screen.getByRole('radio', { name: 'Bệnh viện' }))
    expect(await screen.findByText('[Giả lập] Bệnh viện Thử')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Cơ quan nhà nước' }))
    expect(screen.getByRole('heading', { name: 'Đăng nhập tài khoản cơ quan nhà nước' })).toBeInTheDocument()
  })

  test('an expired session (401) ends only the roles with that token, and the form says it expired', async () => {
    sessionStorage.setItem(TOKEN_KEYS.family, 'tok-a')
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok-a')
    sessionStorage.setItem(TOKEN_KEYS.government, 'tok-b')
    at('?view=hospital')
    route = () => json({}, 401)
    render(<SafetyPage />)
    expect(await screen.findByText('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')).toBeInTheDocument()
    expect(stored()).toEqual({ family: null, hospital: null, government: 'tok-b' })
    fireEvent.click(screen.getByRole('radio', { name: 'Người thân' }))
    expect(screen.getByRole('heading', { name: 'Đăng nhập InsideSync' })).toBeInTheDocument()
  })

  test('"Dùng tài khoản khác cho vai trò này" clears this role only; the next sign-in there overwrites nobody', async () => {
    for (const key of Object.values(TOKEN_KEYS)) sessionStorage.setItem(key, 'tok-a')
    route = withLogin('tok-b', meWith(HOSPITAL, GOVERNMENT))
    render(<SafetyPage />)
    fireEvent.click(await screen.findByRole('button', { name: USE_OTHER }))
    expect(screen.getByRole('heading', { name: 'Đăng nhập InsideSync' })).toBeInTheDocument()
    expect(stored()).toEqual({ family: null, hospital: 'tok-a', government: 'tok-a' })

    signIn()
    expect(await screen.findByText('Chưa có cảnh báo nào được gửi cho bạn')).toBeInTheDocument()
    expect(stored()).toEqual({ family: 'tok-b', hospital: 'tok-a', government: 'tok-a' })
    expect(screen.queryByText(NOTE)).toBeNull()
  })

  test('after "another account", a sign-in serves this role only, even where another role has no token', async () => {
    sessionStorage.setItem(TOKEN_KEYS.family, 'tok-a')
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok-a')
    at('?view=hospital')
    route = withLogin('tok-b', meWith(HOSPITAL))
    render(<SafetyPage />)
    fireEvent.click(await screen.findByRole('button', { name: USE_OTHER }))
    signIn()
    expect(await screen.findByText('[Giả lập] Bệnh viện Thử')).toBeInTheDocument()
    expect(stored()).toEqual({ family: 'tok-a', hospital: 'tok-b', government: null })
  })

  test('not a member of this role: NoRoleCard; leaving it keeps family signed in', async () => {
    sessionStorage.setItem(TOKEN_KEYS.family, 'tok-a')
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok-a')
    at('?view=hospital')
    route = backend(meWith(GOVERNMENT))
    render(<SafetyPage />)
    expect(await screen.findByText('Tài khoản này không thuộc bệnh viện nào trong hệ thống. Không có ca nào được hiển thị.')).toBeInTheDocument()
    expect(urls().some((u) => u.includes('/care/hospital'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập tài khoản khác' }))
    expect(screen.getByRole('heading', { name: 'Đăng nhập tài khoản bệnh viện' })).toBeInTheDocument()
    expect(stored()).toEqual({ family: 'tok-a', hospital: null, government: null })

    fireEvent.click(screen.getByRole('radio', { name: 'Người thân' }))
    expect(await screen.findByText('Chưa có cảnh báo nào được gửi cho bạn')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Đăng nhập InsideSync' })).toBeNull()
  })

  test('onForbidden (membership ended mid-session) clears no token', async () => {
    sessionStorage.setItem(TOKEN_KEYS.family, 'tok')
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok')
    route = backend(meWith(HOSPITAL))
    let seen: RoleViewProps | null = null
    function FakeView(props: RoleViewProps) {
      seen = props
      return <p>fake view</p>
    }
    render(<RoleGate role="hospital" api={createCareApi('/insidesync-api')} view={FakeView} />)
    await screen.findByText('fake view')
    act(() => { seen!.onForbidden() })
    expect(screen.getByRole('button', { name: 'Đăng nhập tài khoản khác' })).toBeInTheDocument()
    expect(stored()).toEqual({ family: 'tok', hospital: 'tok', government: null })
  })

  test('a role on screen follows a sign-out made under another role', async () => {
    sessionStorage.setItem(TOKEN_KEYS.hospital, 'tok')
    sessionStorage.setItem(TOKEN_KEYS.government, 'tok')
    route = backend(meWith(HOSPITAL, GOVERNMENT))
    function FakeView({ organization, onSignOut }: RoleViewProps) {
      return <button type="button" onClick={() => onSignOut(false)}>{`out ${organization.type}`}</button>
    }
    const api = createCareApi('/insidesync-api')
    render(<><RoleGate role="hospital" api={api} view={FakeView} /><RoleGate role="government" api={api} view={FakeView} /></>)
    fireEvent.click(await screen.findByRole('button', { name: 'out HOSPITAL' }))
    expect(screen.getByRole('heading', { name: 'Đăng nhập tài khoản bệnh viện' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Đăng nhập tài khoản cơ quan nhà nước' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'out GOVERNMENT' })).toBeNull()
  })
})
