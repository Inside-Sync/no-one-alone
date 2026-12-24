/**
 * The HTTP layer of the hospital and government views (and anything new in the Safety calls tab): one `request` that
 * talks to the InsideSync backend, sends the bearer token, and turns every failure into a typed `CareApiError`.
 * It never logs a token, a body or a response. Small JSON readers for the response parsers live here too.
 *
 * Error sorting (plan section 4): `401`, and `403` without a known `errorCode`, mean the session is over (the JWT filter
 * answers 403 to a bad token). `403 NOT_ORGANIZATION_MEMBER` means signed in but not a member of the right organization.
 */

import { DeadlineError, withDeadline } from './deadline'

export type CareApiErrorKind =
  | 'unauthorized' | 'forbidden' | 'notFound' | 'conflict' | 'badRequest' | 'network' | 'server' | 'badResponse' | 'aborted'

/** The backend's error code for "not an active member of an active organization of the right type". */
export const NOT_ORGANIZATION_MEMBER = 'NOT_ORGANIZATION_MEMBER'

export class CareApiError extends Error {
  readonly kind: CareApiErrorKind
  /** HTTP status, or null when no response came (network, aborted) or the body was unreadable before a status. */
  readonly status: number | null
  /** `ErrorDTO.errorCode`, or null when the response had none. */
  readonly errorCode: string | null
  /** `ErrorDTO.errors.reason` when it is a string (`HOSPITAL_REQUEST_NOT_ALLOWED` carries one), else null. */
  readonly reason: string | null
  constructor(kind: CareApiErrorKind, status: number | null = null, errorCode: string | null = null, reason: string | null = null) {
    super(`InsideSync request failed: ${kind}${status === null ? '' : ` (${status})`}${errorCode === null ? '' : ` ${errorCode}`}`)
    this.name = 'CareApiError'
    this.kind = kind
    this.status = status
    this.errorCode = errorCode
    this.reason = reason
  }
}

export const isCareApiError = (e: unknown): e is CareApiError => e instanceof CareApiError

/** The response did not have the expected shape (for parsers). */
export const badResponse = (status: number | null = null): CareApiError => new CareApiError('badResponse', status)

// ---- JSON readers -------------------------------------------------------------------------------------------------

export type JsonObject = Readonly<Record<string, unknown>>
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v)
/** A non-empty string, else null. */
export const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
/** A finite number, else null. */
export const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
/** `true` only for the boolean true (a missing flag reads as false). */
export const flag = (v: unknown): boolean => v === true
/** An enum value the web knows, else null (a value added later on the backend reads as unknown, not as a crash). */
export const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | null =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null

// ---- Request ------------------------------------------------------------------------------------------------------

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'
export type FetchFn = typeof fetch

export interface RequestOptions<T> {
  readonly method?: HttpMethod
  /** Bearer token; left out for `/auth/login`. */
  readonly token?: string | null
  /** Sent as JSON. */
  readonly body?: unknown
  readonly signal?: AbortSignal
  /** Reads the JSON body (null for an empty body, such as a 204) into the caller's type; throws `badResponse()` when it does not fit. */
  readonly parse: (body: unknown) => T
  /** For tests; the global fetch otherwise. */
  readonly fetchImpl?: FetchFn
}

const isAbort = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError'

/** Reads a body as JSON; an empty body is null. */
async function readJson(res: Response): Promise<unknown> {
  const text = await res.text()
  if (text.trim() === '') return null
  return JSON.parse(text) as unknown
}

function kindOf(status: number, errorCode: string | null): CareApiErrorKind {
  if (status === 401) return 'unauthorized'
  if (status === 403) return errorCode === NOT_ORGANIZATION_MEMBER ? 'forbidden' : 'unauthorized'
  if (status === 404) return 'notFound'
  if (status === 409) return 'conflict'
  if (status === 400 || status === 422) return 'badRequest'
  return 'server'
}

/** The failed response as a `CareApiError`, with the `ErrorDTO` code when the body has one. */
async function errorOf(res: Response): Promise<CareApiError> {
  let errorCode: string | null = null
  let reason: string | null = null
  try {
    const body = await readJson(res)
    if (isObject(body)) {
      errorCode = str(body.errorCode)
      reason = isObject(body.errors) ? str(body.errors.reason) : null
    }
  } catch (e) {
    if (isAbort(e)) return new CareApiError('aborted', res.status)
    // An unreadable error body still has its status: sorted below without a code.
  }
  return new CareApiError(kindOf(res.status, errorCode), res.status, errorCode, reason)
}

/**
 * `{base}{path}` with the token and JSON body; resolves to `parse(body)`, or throws a `CareApiError`.
 * No answer within `REQUEST_TIMEOUT_MS` is a `network` error; an action may still have reached the backend.
 */
export async function request<T>(base: string, path: string, options: RequestOptions<T>): Promise<T> {
  try {
    return await withDeadline((signal) => send(base, path, { ...options, signal }), options.signal)
  } catch (e) {
    throw e instanceof DeadlineError ? new CareApiError('network') : e
  }
}

async function send<T>(base: string, path: string, options: RequestOptions<T>): Promise<T> {
  const { method = 'GET', token = null, body, signal, parse, fetchImpl = (...a) => fetch(...a) } = options
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let res: Response
  try {
    res = await fetchImpl(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal })
  } catch (e) {
    throw new CareApiError(isAbort(e) ? 'aborted' : 'network')
  }
  if (!res.ok) throw await errorOf(res)

  let raw: unknown
  try {
    raw = await readJson(res)
  } catch (e) {
    throw isAbort(e) ? new CareApiError('aborted', res.status) : badResponse(res.status)
  }
  return parse(raw)
}
