import { vi } from 'vitest'
import { createCareApi, organizationOf, toCareMe } from '@/features/individual/safety/shared/careApi'
import { badResponse, CareApiError, request } from '@/features/individual/safety/shared/http'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const errorDto = (status: number, errorCode: string | null, errors: unknown = null) =>
  json({ success: false, message: 'x', errorCode, status, path: '/api/x', timestamp: '2026-12-23T00:00:00Z', errors }, status)
const any = (body: unknown) => body

const fails = (res: Response | (() => never)) =>
  request('/b', '/p', { token: 't', parse: any, fetchImpl: async () => (typeof res === 'function' ? res() : res) })

describe('request', () => {
  test('sends the bearer token and a JSON body, and parses the answer', async () => {
    const f = vi.fn(async () => json({ ok: 1 }))
    const r = await request('/b', '/care/x', { method: 'POST', token: 'tok', body: { a: 1 }, parse: (b) => b, fetchImpl: f })
    expect(r).toEqual({ ok: 1 })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/b/care/x')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'Content-Type': 'application/json', Accept: 'application/json' })
    expect(JSON.parse(String(init.body))).toEqual({ a: 1 })
  })
  test('GET without a token sends no Authorization and no body', async () => {
    const f = vi.fn(async () => json([]))
    await request('/b', '/p', { parse: any, fetchImpl: f })
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.method).toBe('GET')
    expect(init.headers).not.toHaveProperty('Authorization')
    expect(init.body).toBeUndefined()
  })
  test('an empty body (204) is parsed as null', async () => {
    const parse = vi.fn(() => 'done')
    expect(await request('/b', '/p', { method: 'POST', token: 't', parse, fetchImpl: async () => new Response(null, { status: 204 }) })).toBe('done')
    expect(parse).toHaveBeenCalledWith(null)
  })
  test('401, and 403 without a known code, end the session', async () => {
    await expect(fails(json({}, 401))).rejects.toMatchObject({ kind: 'unauthorized', status: 401 })
    await expect(fails(new Response('Forbidden', { status: 403 }))).rejects.toMatchObject({ kind: 'unauthorized', status: 403, errorCode: null })
    await expect(fails(errorDto(403, 'SOMETHING_ELSE'))).rejects.toMatchObject({ kind: 'unauthorized', errorCode: 'SOMETHING_ELSE' })
  })
  test('403 NOT_ORGANIZATION_MEMBER is forbidden, not a sign-out', async () => {
    await expect(fails(errorDto(403, 'NOT_ORGANIZATION_MEMBER'))).rejects.toMatchObject({ kind: 'forbidden', status: 403, errorCode: 'NOT_ORGANIZATION_MEMBER' })
  })
  test('404, 409 (with errorCode and errors.reason), 400, 500', async () => {
    await expect(fails(errorDto(404, 'CASE_NOT_FOUND'))).rejects.toMatchObject({ kind: 'notFound', errorCode: 'CASE_NOT_FOUND' })
    await expect(fails(errorDto(409, 'ALREADY_ACCEPTED'))).rejects.toMatchObject({ kind: 'conflict', errorCode: 'ALREADY_ACCEPTED', reason: null })
    await expect(fails(errorDto(409, 'HOSPITAL_REQUEST_NOT_ALLOWED', { reason: 'NOT_ON_SCENE' })))
      .rejects.toMatchObject({ kind: 'conflict', errorCode: 'HOSPITAL_REQUEST_NOT_ALLOWED', reason: 'NOT_ON_SCENE' })
    await expect(fails(errorDto(400, 'INVALID_INPUT'))).rejects.toMatchObject({ kind: 'badRequest', errorCode: 'INVALID_INPUT' })
    await expect(fails(new Response('<html>', { status: 502 }))).rejects.toMatchObject({ kind: 'server', status: 502, errorCode: null })
  })
  test('a throw is a network error; an abort is aborted; bad JSON is a bad response', async () => {
    await expect(fails(() => { throw new TypeError('offline') })).rejects.toMatchObject({ kind: 'network', status: null })
    await expect(fails(() => { throw new DOMException('stop', 'AbortError') })).rejects.toMatchObject({ kind: 'aborted' })
    await expect(fails(new Response('{not json', { status: 200 }))).rejects.toMatchObject({ kind: 'badResponse', status: 200 })
    await expect(fails(json({}))).resolves.toEqual({})
  })
  test('errors are CareApiError instances', async () => {
    await expect(fails(json({}, 500))).rejects.toBeInstanceOf(CareApiError)
    expect(badResponse()).toMatchObject({ kind: 'badResponse' })
  })
})

describe('care api', () => {
  const me = {
    userId: 'u1',
    displayName: null,
    organizations: [
      { id: 'g1', type: 'GOVERNMENT', name: '[Giả lập] Sở Y tế', role: 'STAFF' },
      { id: 'h1', type: 'HOSPITAL', name: '[Giả lập] Bệnh viện A', role: 'MANAGER' },
      { id: 'h2', type: 'HOSPITAL', name: '[Giả lập] Bệnh viện B', role: 'STAFF' },
      { id: 'x', type: 'CLINIC', name: 'new type', role: 'STAFF' },
      { type: 'HOSPITAL', name: 'no id' },
    ],
  }

  test('me reads GET /care/me with the token; unknown types and entries without an id are left out', async () => {
    const f = vi.fn(async () => json(me))
    const r = await createCareApi('/b', f).me('tok')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/b/care/me')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(r.userId).toBe('u1')
    expect(r.displayName).toBeNull()
    expect(r.organizations.map((o) => o.id)).toEqual(['g1', 'h1', 'h2'])
  })
  test('the view acts for the first organization of its type, or none', () => {
    const parsed = toCareMe(me)
    expect(organizationOf(parsed, 'HOSPITAL')).toEqual({ id: 'h1', type: 'HOSPITAL', name: '[Giả lập] Bệnh viện A', role: 'MANAGER' })
    expect(organizationOf(parsed, 'GOVERNMENT')?.id).toBe('g1')
    expect(organizationOf(toCareMe({ userId: 'u', displayName: 'A', organizations: [] }), 'HOSPITAL')).toBeNull()
  })
  test('a /care/me without a user id or organizations is a bad response', () => {
    expect(() => toCareMe({ organizations: [] })).toThrow(CareApiError)
    expect(() => toCareMe({ userId: 'u' })).toThrow(CareApiError)
    expect(() => toCareMe([])).toThrow(CareApiError)
  })
  test('login posts the credentials without a token and reads data.accessToken', async () => {
    const f = vi.fn(async () => json({ success: true, data: { accessToken: 'tok-a' } }))
    expect(await createCareApi('/b', f).login('a@b.vn', 'pw')).toBe('tok-a')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/b/auth/login')
    expect(init.headers).not.toHaveProperty('Authorization')
    expect(JSON.parse(String(init.body))).toEqual({ email: 'a@b.vn', password: 'pw' })
    await expect(createCareApi('/b', async () => json({ data: {} })).login('a', 'b')).rejects.toMatchObject({ kind: 'badResponse' })
    await expect(createCareApi('/b', async () => json({}, 401)).login('a', 'b')).rejects.toMatchObject({ kind: 'unauthorized' })
  })
  test('request is bound to the base and fetch of the client', async () => {
    const f = vi.fn(async () => json({ cases: [] }))
    await createCareApi('/b', f).request('/care/hospital/cases?state=open', { token: 't', parse: any })
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('/b/care/hospital/cases?state=open')
  })
})
