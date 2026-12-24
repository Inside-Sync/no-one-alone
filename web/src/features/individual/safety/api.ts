/**
 * InsideSync API client for the Safety calls tab. It talks to the InsideSync backend only (never the demo data layer,
 * Firestore or core-api). The access token lives in sessionStorage (roles/roleSession), so it is gone when the browser tab
 * closes; one sign-in may serve several roles there.
 * Nothing here logs the token, the email or the password.
 */

import type {
  CloseReason, HelperAnswer, HelperAnswerResult, HelperEntry, HospitalCancelReason, HospitalRequestReason, IncidentOutcome, IncidentStatus,
  LocationFix, MedicalView, MyResponse, TriggerKind, WatchedIncident,
} from './types'
import { CANNOT_REQUEST_REASONS, MEDICAL_STATUSES, NO_HOSPITAL_REASONS, PROMPT_115_REASONS } from './types'
import { DeadlineError, withDeadline } from './shared/deadline'
import { flag, isObject, num, oneOf, str } from './shared/http'
import { clearToken as clearRoleToken, readToken as readRoleToken, saveToken as saveRoleToken, TOKEN_KEYS } from './roles/roleSession'

export type SafetyApiErrorKind = 'unauthorized' | 'notFound' | 'conflict' | 'badRequest' | 'network' | 'server' | 'badResponse' | 'aborted'

/**
 * A failed call, sorted into what the page can tell the helper. `unauthorized` = 401 or 403 (no family endpoint has a
 * 403 business error). `network` = no answer, or none within the time limit: an action may still have reached the
 * backend. `conflict` (409) carries the `ErrorDTO` code and `errors.reason`, so the page can say why.
 */
export class SafetyApiError extends Error {
  readonly kind: SafetyApiErrorKind
  readonly status: number | null
  /** `ErrorDTO.errorCode`, or null. */
  readonly errorCode: string | null
  /** `ErrorDTO.errors.reason` when it is a string, or null. */
  readonly reason: string | null
  constructor(kind: SafetyApiErrorKind, status: number | null = null, errorCode: string | null = null, reason: string | null = null) {
    super(`InsideSync request failed: ${kind}${status === null ? '' : ` (${status})`}${errorCode === null ? '' : ` ${errorCode}`}`)
    this.name = 'SafetyApiError'
    this.kind = kind
    this.status = status
    this.errorCode = errorCode
    this.reason = reason
  }
}

export const isSafetyApiError = (e: unknown): e is SafetyApiError => e instanceof SafetyApiError

/** sessionStorage key of the family session (roles/roleSession holds the keys of every role). */
export const TOKEN_KEY = TOKEN_KEYS.family

/**
 * The family role's token alone (roles/roleSession holds all three, and the sign-in and sign-out rules that can touch
 * several roles at once). These read or change the family key only.
 */
export const readToken = (): string | null => readRoleToken('family')
export const saveToken = (token: string): void => saveRoleToken('family', token)
export const clearToken = (): void => clearRoleToken('family')

type FetchFn = typeof fetch

const STATUSES: readonly IncidentStatus[] = ['RINGING', 'FALLBACK_PROMPT', 'IN_CALL', 'ALERTED', 'ACKNOWLEDGED', 'ON_SCENE', 'CLOSED']
const OUTCOMES: readonly IncidentOutcome[] = ['USER_OK', 'HELP_REQUESTED', 'RED_FLAG', 'NO_ANSWER', 'UNDETERMINED', 'UNREACHABLE']
const TRIGGERS: readonly TriggerKind[] = ['HEART_RATE_HIGH', 'HEART_RATE_LOW']
const RESPONSES: readonly MyResponse[] = ['NONE', 'ON_MY_WAY', 'ARRIVED', 'CANNOT', 'RESOLVED']
const CLOSE_REASONS: readonly CloseReason[] = ['USER_OK', 'USER_OK_LATE', 'HELPER_RESOLVED', 'HOSPITAL_HANDLED', 'EXPIRED']

/** The watch list: open incidents plus those closed in the last 30 minutes (an older backend ignores the flag). */
export const WATCHING_PATH = '/safety-incidents/watching?recentlyClosed=true'

function toLocation(v: unknown): LocationFix | null {
  if (!isObject(v)) return null
  const lat = num(v.lat)
  const lng = num(v.lng)
  const capturedAt = str(v.capturedAt)
  if (lat === null || lng === null || capturedAt === null) return null
  return { lat, lng, accuracyM: num(v.accuracyM), capturedAt }
}

/** `MedicalViewDto`, or null when the backend sent none (older backend). */
export function toMedicalView(v: unknown): MedicalView | null {
  if (!isObject(v)) return null
  const hospital = isObject(v.hospital) ? v.hospital : null
  const hospitalName = hospital ? str(hospital.name) : null
  return {
    status: oneOf(v.status, MEDICAL_STATUSES),
    canRequestHospital: flag(v.canRequestHospital),
    cannotRequestReason: oneOf(v.cannotRequestReason, CANNOT_REQUEST_REASONS),
    cannotRequestReasonRaw: str(v.cannotRequestReason),
    canCancel: flag(v.canCancel),
    requestsLeft: num(v.requestsLeft),
    noHospitalReason: oneOf(v.noHospitalReason, NO_HOSPITAL_REASONS),
    requestedAt: str(v.requestedAt),
    hospital: hospital && hospitalName !== null ? { name: hospitalName, phone: str(hospital.phone) } : null,
    acceptedAt: str(v.acceptedAt),
    dispatchedAt: str(v.dispatchedAt),
    arrivedAt: str(v.arrivedAt),
    prompt115: flag(v.prompt115),
    prompt115Reason: oneOf(v.prompt115Reason, PROMPT_115_REASONS),
    emergencyCalledAt: str(v.emergencyCalledAt),
  }
}

/** The helpers list, or null when the backend sent none (older backend). Entries that are not objects are skipped. */
function toHelpers(v: unknown): HelperEntry[] | null {
  if (!Array.isArray(v)) return null
  return v.flatMap((h) => (isObject(h)
    ? [{ displayName: str(h.displayName), response: oneOf(h.response, RESPONSES), respondedAt: str(h.respondedAt), isMe: flag(h.isMe) }]
    : []))
}

/** One `WatchedIncidentDto`, or null when it has no id. */
export function toWatchedIncident(v: unknown): WatchedIncident | null {
  if (!isObject(v)) return null
  const incidentId = str(v.incidentId)
  if (incidentId === null) return null
  return {
    incidentId,
    wearerUserId: str(v.wearerUserId),
    wearerDisplayName: str(v.wearerDisplayName),
    status: oneOf(v.status, STATUSES),
    outcome: oneOf(v.outcome, OUTCOMES),
    triggerKind: oneOf(v.triggerKind, TRIGGERS),
    detectedAt: str(v.detectedAt),
    alertedAt: str(v.alertedAt),
    acknowledgedAt: str(v.acknowledgedAt),
    myResponse: oneOf(v.myResponse, RESPONSES),
    address: str(v.address),
    homeLat: num(v.homeLat),
    homeLng: num(v.homeLng),
    lastLocation: toLocation(v.lastLocation),
    wearerPhone: str(v.wearerPhone),
    areaName: str(v.areaName),
    onSceneAt: str(v.onSceneAt),
    closedAt: str(v.closedAt),
    closeReason: oneOf(v.closeReason, CLOSE_REASONS),
    wearerSaysOkAt: str(v.wearerSaysOkAt),
    // An older backend sends no flag: "all is well" stays offered, as before.
    canResolve: v.canResolve !== false,
    helpers: toHelpers(v.helpers),
    medical: toMedicalView(v.medical),
  }
}

export interface AnswerOptions {
  /** Only with RESOLVED, after the helper confirmed that closing cancels the hospital request. */
  readonly cancelHospital?: boolean
}

export interface SafetyApi {
  login(email: string, password: string, signal?: AbortSignal): Promise<string>
  watching(token: string, signal?: AbortSignal): Promise<WatchedIncident[]>
  answer(token: string, incidentId: string, answer: HelperAnswer, signal?: AbortSignal, options?: AnswerOptions): Promise<HelperAnswerResult>
  requestHospital(token: string, incidentId: string, reason: HospitalRequestReason | null, signal?: AbortSignal): Promise<MedicalView>
  cancelHospital(token: string, incidentId: string, reason: HospitalCancelReason, signal?: AbortSignal): Promise<MedicalView>
  /** Records that someone pressed "Gọi 115" (the backend keeps the first press only). */
  emergencyCalled(token: string, incidentId: string, signal?: AbortSignal): Promise<MedicalView>
}

function kindOf(status: number): SafetyApiErrorKind {
  if (status === 404) return 'notFound'
  if (status === 409) return 'conflict'
  if (status === 400 || status === 422) return 'badRequest'
  return 'server'
}

const isAbort = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError'

/** A failed response (not 401/403) as a `SafetyApiError`, with the `ErrorDTO` code and reason when the body has them. */
async function errorOf(res: Response): Promise<SafetyApiError> {
  let errorCode: string | null = null
  let reason: string | null = null
  try {
    const body = (await res.json()) as unknown
    if (isObject(body)) {
      errorCode = str(body.errorCode)
      reason = isObject(body.errors) ? str(body.errors.reason) : null
    }
  } catch (e) {
    if (isAbort(e)) return new SafetyApiError('aborted', res.status)
    // An unreadable error body keeps its status and is sorted without a code.
  }
  return new SafetyApiError(kindOf(res.status), res.status, errorCode, reason)
}

/** The client for `base` (from `insideSyncApiBase()`). `fetchImpl` is for tests. */
export function createSafetyApi(base: string, fetchImpl: FetchFn = (...a) => fetch(...a)): SafetyApi {
  /** One call; no answer within the time limit is a `network` error, so a stalled poll shows as stale. */
  async function call(path: string, init: RequestInit): Promise<unknown> {
    try {
      return await withDeadline((signal) => send(path, { ...init, signal }), init.signal)
    } catch (e) {
      throw e instanceof DeadlineError ? new SafetyApiError('network') : e
    }
  }
  async function send(path: string, init: RequestInit): Promise<unknown> {
    let res: Response
    try {
      res = await fetchImpl(`${base}${path}`, { ...init, headers: { Accept: 'application/json', ...init.headers } })
    } catch (e) {
      if (isAbort(e)) throw new SafetyApiError('aborted')
      throw new SafetyApiError('network')
    }
    if (res.status === 401 || res.status === 403) throw new SafetyApiError('unauthorized', res.status)
    if (!res.ok) throw await errorOf(res)
    try {
      return (await res.json()) as unknown
    } catch (e) {
      if (isAbort(e)) throw new SafetyApiError('aborted')
      throw new SafetyApiError('badResponse', res.status)
    }
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
  const json = { 'Content-Type': 'application/json' }
  const incidentPath = (incidentId: string, rest: string) => `/safety-incidents/${encodeURIComponent(incidentId)}${rest}`
  /** A POST whose answer is a `MedicalViewDto`. */
  async function postMedical(token: string, path: string, body: unknown, signal?: AbortSignal): Promise<MedicalView> {
    const medical = toMedicalView(await call(path, { method: 'POST', headers: { ...auth(token), ...json }, body: JSON.stringify(body), signal }))
    if (!medical) throw new SafetyApiError('badResponse')
    return medical
  }

  return {
    async login(email, password, signal) {
      const body = await call('/auth/login', { method: 'POST', headers: json, body: JSON.stringify({ email, password }), signal })
      // `{success, message, data: AuthDTO}`; `accessToken` is the current field, `token` the older copy of it.
      const data = isObject(body) ? body.data : null
      const token = isObject(data) ? str(data.accessToken) ?? str(data.token) : null
      if (!token) throw new SafetyApiError('badResponse')
      return token
    },
    async watching(token, signal) {
      const body = await call(WATCHING_PATH, { method: 'GET', headers: auth(token), signal })
      if (!Array.isArray(body)) throw new SafetyApiError('badResponse')
      return body.flatMap((v) => {
        const incident = toWatchedIncident(v)
        return incident ? [incident] : []
      })
    },
    async answer(token, incidentId, answer, signal, options) {
      const payload = answer === 'RESOLVED' && options?.cancelHospital === true ? { response: answer, cancelHospital: true } : { response: answer }
      const body = await call(incidentPath(incidentId, '/helper-response'), {
        method: 'POST', headers: { ...auth(token), ...json }, body: JSON.stringify(payload), signal,
      })
      if (!isObject(body)) throw new SafetyApiError('badResponse')
      return {
        incidentId: str(body.incidentId) ?? incidentId,
        status: oneOf(body.status, STATUSES),
        closeReason: oneOf(body.closeReason, CLOSE_REASONS),
        myResponse: oneOf(body.myResponse, RESPONSES),
      }
    },
    requestHospital(token, incidentId, reason, signal) {
      return postMedical(token, incidentPath(incidentId, '/hospital-request'), reason === null ? {} : { reason }, signal)
    },
    cancelHospital(token, incidentId, reason, signal) {
      return postMedical(token, incidentPath(incidentId, '/hospital-request/cancel'), { reason }, signal)
    },
    emergencyCalled(token, incidentId, signal) {
      return postMedical(token, incidentPath(incidentId, '/emergency-called'), {}, signal)
    },
  }
}
