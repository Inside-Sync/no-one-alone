import { vi } from 'vitest'
import { insideSyncApiBase, safetyCallsOn } from '@/config/insideSync'
import { clearToken, createSafetyApi, readToken, saveToken, SafetyApiError, TOKEN_KEY } from '@/features/individual/safety/api'

afterEach(() => { vi.unstubAllEnvs(); sessionStorage.clear() })

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('base URL rules', () => {
  test('empty or missing: off', () => {
    vi.stubEnv('VITE_INSIDESYNC_API_URL', '')
    expect(insideSyncApiBase()).toBeNull()
    expect(safetyCallsOn()).toBe(false)
    vi.stubEnv('VITE_INSIDESYNC_API_URL', '   ')
    expect(insideSyncApiBase()).toBeNull()
  })
  test('the demo core-api (/api...) is refused', () => {
    for (const v of ['/api', '/api/', '/api/insidesync']) {
      vi.stubEnv('VITE_INSIDESYNC_API_URL', v)
      expect(insideSyncApiBase(), v).toBeNull()
    }
  })
  test('a proxy path or a full URL is used, without a trailing slash', () => {
    vi.stubEnv('VITE_INSIDESYNC_API_URL', '/insidesync-api/')
    expect(insideSyncApiBase()).toBe('/insidesync-api')
    expect(safetyCallsOn()).toBe(true)
    vi.stubEnv('VITE_INSIDESYNC_API_URL', 'https://be.example.test/api')
    expect(insideSyncApiBase()).toBe('https://be.example.test/api')
  })
})

describe('client', () => {
  test('login posts the credentials and returns the access token from data', async () => {
    const f = vi.fn(async () => json({ success: true, message: 'ok', data: { accessToken: 'tok-a', token: 'tok-old' } }))
    const token = await createSafetyApi('/x', f).login('a@b.vn', 'pw')
    expect(token).toBe('tok-a')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/x/auth/login')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({ email: 'a@b.vn', password: 'pw' })
  })
  test('login falls back to the older token field; no token is a bad response', async () => {
    expect(await createSafetyApi('/x', async () => json({ data: { token: 'tok-old' } })).login('a', 'b')).toBe('tok-old')
    await expect(createSafetyApi('/x', async () => json({ data: {} })).login('a', 'b')).rejects.toMatchObject({ kind: 'badResponse' })
  })
  test('watching sends the bearer token and keeps nullable fields as null', async () => {
    const f = vi.fn(async () => json([
      { incidentId: 'i1', status: 'ALERTED', outcome: 'SOMETHING_NEW', triggerKind: null, address: null, homeLat: null, lastLocation: null, myResponse: null },
      { noId: true },
    ]))
    const list = await createSafetyApi('/x', f).watching('tok')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/x/safety-incidents/watching?recentlyClosed=true')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ incidentId: 'i1', status: 'ALERTED', outcome: null, triggerKind: null, address: null, homeLat: null, lastLocation: null, wearerDisplayName: null })
  })
  test('401 and 403 are unauthorized; 500 is a server error; a throw is a network error', async () => {
    await expect(createSafetyApi('/x', async () => json({}, 401)).watching('t')).rejects.toMatchObject({ kind: 'unauthorized', status: 401 })
    await expect(createSafetyApi('/x', async () => json({}, 403)).watching('t')).rejects.toMatchObject({ kind: 'unauthorized' })
    await expect(createSafetyApi('/x', async () => json({}, 500)).watching('t')).rejects.toMatchObject({ kind: 'server' })
    await expect(createSafetyApi('/x', async () => { throw new TypeError('offline') }).watching('t')).rejects.toBeInstanceOf(SafetyApiError)
    await expect(createSafetyApi('/x', async () => { throw new TypeError('offline') }).watching('t')).rejects.toMatchObject({ kind: 'network' })
  })
  test('answer posts {response} to the incident and reads the result', async () => {
    const f = vi.fn(async () => json({ incidentId: 'i1', status: 'ACKNOWLEDGED', closeReason: null, myResponse: 'ON_MY_WAY' }))
    const r = await createSafetyApi('/x', f).answer('tok', 'i1', 'ON_MY_WAY')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/x/safety-incidents/i1/helper-response')
    expect(JSON.parse(String(init.body))).toEqual({ response: 'ON_MY_WAY' })
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(r).toEqual({ incidentId: 'i1', status: 'ACKNOWLEDGED', closeReason: null, myResponse: 'ON_MY_WAY' })
  })
  test('the token lives in sessionStorage only', () => {
    saveToken('tok')
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe('tok')
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
    expect(readToken()).toBe('tok')
    clearToken()
    expect(readToken()).toBeNull()
  })
})
