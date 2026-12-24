/**
 * The InsideSync client shared by the hospital and government views: sign-in, `GET /care/me` (plan section 4.1), and
 * `request`, already bound to the API base, for the view's own endpoints (hospitalApi, governmentApi build on it).
 */

import { badResponse, isObject, oneOf, request, str, type FetchFn, type HttpMethod } from './http'

export const CARE_ORGANIZATION_TYPES = ['HOSPITAL', 'GOVERNMENT'] as const
export type CareOrganizationType = (typeof CARE_ORGANIZATION_TYPES)[number]
export const CARE_MEMBER_ROLES = ['STAFF', 'MANAGER'] as const
export type CareMemberRole = (typeof CARE_MEMBER_ROLES)[number]

/** One organization the signed-in account is an active member of. */
export interface CareOrganization {
  readonly id: string
  readonly type: CareOrganizationType
  readonly name: string
  /** Null when the backend sends a role the web does not know yet. */
  readonly role: CareMemberRole | null
}

/** `GET /care/me`. */
export interface CareMe {
  readonly userId: string
  readonly displayName: string | null
  /** In the backend's order; entries of an unknown type or without an id are left out. */
  readonly organizations: readonly CareOrganization[]
}

function toOrganization(v: unknown): CareOrganization | null {
  if (!isObject(v)) return null
  const id = str(v.id)
  const type = oneOf(v.type, CARE_ORGANIZATION_TYPES)
  if (id === null || type === null) return null
  return { id, type, name: str(v.name) ?? '', role: oneOf(v.role, CARE_MEMBER_ROLES) }
}

/** Reads a `GET /care/me` body; throws `badResponse` without a user id or an organizations array. */
export function toCareMe(v: unknown): CareMe {
  if (!isObject(v)) throw badResponse()
  const userId = str(v.userId)
  if (userId === null || !Array.isArray(v.organizations)) throw badResponse()
  return {
    userId,
    displayName: str(v.displayName),
    organizations: v.organizations.flatMap((o) => {
      const org = toOrganization(o)
      return org ? [org] : []
    }),
  }
}

/**
 * The organization a view acts for: the first one of `type` in the backend's list (the backend lists the oldest
 * membership first; picking among several is for later), or null when there is none.
 */
export const organizationOf = (me: CareMe, type: CareOrganizationType): CareOrganization | null =>
  me.organizations.find((o) => o.type === type) ?? null

export interface CareRequestOptions<T> {
  readonly method?: HttpMethod
  readonly token: string
  readonly body?: unknown
  readonly signal?: AbortSignal
  readonly parse: (body: unknown) => T
}

export interface CareApi {
  /** `POST /auth/login`; resolves to the access token. 401 is `unauthorized`. */
  login(email: string, password: string, signal?: AbortSignal): Promise<string>
  /** `GET /care/me`. */
  me(token: string, signal?: AbortSignal): Promise<CareMe>
  /** Any InsideSync endpoint, with this client's base and fetch (see shared/http `request`). */
  request<T>(path: string, options: CareRequestOptions<T>): Promise<T>
}

/** The client for `base` (from `insideSyncApiBase()`). `fetchImpl` is for tests. */
export function createCareApi(base: string, fetchImpl?: FetchFn): CareApi {
  const call = <T>(path: string, options: CareRequestOptions<T>): Promise<T> => request(base, path, { ...options, fetchImpl })
  return {
    login(email, password, signal) {
      return request(base, '/auth/login', {
        method: 'POST',
        body: { email, password },
        signal,
        fetchImpl,
        // `{success, message, data: AuthDTO}`; `accessToken` is the current field, `token` the older copy of it.
        parse: (body) => {
          const data = isObject(body) ? body.data : null
          const token = isObject(data) ? str(data.accessToken) ?? str(data.token) : null
          if (token === null) throw badResponse()
          return token
        },
      })
    },
    me(token, signal) {
      return call('/care/me', { token, signal, parse: toCareMe })
    },
    request: call,
  }
}
