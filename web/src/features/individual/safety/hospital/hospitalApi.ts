/**
 * The hospital endpoints (plan section 4.3) on top of the shared InsideSync client, and the readers of their answers.
 *
 * Privacy rule enforced here, before anything reaches state or the screen: a case summary is read key by key from the
 * allowed list only, and a detail's `wearer`, `place` and `helpersOnScene` are read only when `identityVisible === true`.
 * A backend that sends identity for a case it should not is ignored.
 */

import type { CareApi } from '../shared/careApi'
import { badResponse, flag, isObject, num, oneOf, str, type JsonObject } from '../shared/http'
import {
  AGE_BANDS, CASE_OUTCOMES, CASE_STATES, CASE_TRIGGERS, DISPOSITIONS, FAMILY_CANCEL_REASONS,
  type CaseIdentity, type CaseLocationFix, type CasePerson, type CasePlace, type CasePosition, type CaseSection,
  type Disposition, type HospitalCaseDetail, type HospitalCaseList, type HospitalCaseSummary,
} from './hospitalTypes'

/** The longest reason the backend takes (decline, withdraw). */
export const REASON_MAX_LENGTH = 200

const time = (v: unknown): number | null => {
  const s = str(v)
  if (s === null) return null
  const t = Date.parse(s)
  return Number.isNaN(t) ? null : t
}

/** One case summary, or null when it has no id (nothing can be done with it). Only the allowed keys are read. */
export function toCaseSummary(v: unknown): HospitalCaseSummary | null {
  if (!isObject(v)) return null
  const caseId = str(v.caseId)
  if (caseId === null) return null
  const km = num(v.approxDistanceKm)
  return {
    caseId,
    state: oneOf(v.state, CASE_STATES),
    areaName: str(v.areaName),
    approxDistanceKm: km === null || km < 0 ? null : Math.round(km),
    triggerKind: oneOf(v.triggerKind, CASE_TRIGGERS),
    outcome: oneOf(v.outcome, CASE_OUTCOMES),
    ageBand: oneOf(v.ageBand, AGE_BANDS),
    requestedAt: str(v.requestedAt),
    helperOnScene: flag(v.helperOnScene),
    prompt115: flag(v.prompt115),
    emergencyCalled: flag(v.emergencyCalled),
    acceptedAt: str(v.acceptedAt),
    dispatchedAt: str(v.dispatchedAt),
    arrivedAt: str(v.arrivedAt),
    closedAt: str(v.closedAt),
    dispatchOverdue: flag(v.dispatchOverdue),
    wearerSaysOk: flag(v.wearerSaysOk),
    cancelledByFamily: flag(v.cancelledByFamily),
    disposition: oneOf(v.disposition, DISPOSITIONS),
  }
}

/** `GET /care/hospital/cases`: throws `badResponse` without a cases array; cases without an id are left out. */
export function toCaseList(v: unknown): HospitalCaseList {
  if (!isObject(v) || !Array.isArray(v.cases)) throw badResponse()
  return {
    organizationName: isObject(v.organization) ? str(v.organization.name) : null,
    serverTimeMs: time(v.serverTime),
    cases: v.cases.flatMap((c) => {
      const summary = toCaseSummary(c)
      return summary ? [summary] : []
    }),
  }
}

const toPosition = (v: unknown): CasePosition | null => {
  if (!isObject(v)) return null
  const lat = num(v.lat)
  const lng = num(v.lng)
  return lat === null || lng === null ? null : { lat, lng }
}

const toFix = (v: unknown): CaseLocationFix | null => {
  const at = toPosition(v)
  if (!at || !isObject(v)) return null
  return { ...at, accuracyM: num(v.accuracyM), capturedAt: str(v.capturedAt) }
}

const toPerson = (v: unknown): CasePerson | null => {
  if (!isObject(v)) return null
  const name = str(v.displayName)?.trim() ?? ''
  const phone = str(v.phone)?.trim() || null
  if (name === '' && phone === null) return null
  return { displayName: name, phone }
}

const toPlace = (v: unknown): CasePlace | null => {
  if (!isObject(v)) return null
  return {
    addressLine: str(v.addressLine)?.trim() || null,
    areaName: str(v.areaName),
    home: toPosition(v.home),
    lastLocation: toFix(v.lastLocation),
  }
}

/** Identity fields of a detail body. Call only after checking `identityVisible === true`. */
const toIdentity = (v: JsonObject): CaseIdentity => ({
  wearer: toPerson(v.wearer),
  place: toPlace(v.place),
  helpersOnScene: Array.isArray(v.helpersOnScene)
    ? v.helpersOnScene.flatMap((h) => {
      const p = toPerson(h)
      return p ? [p] : []
    })
    : [],
})

/** A `HospitalCaseDetailDto`; throws `badResponse` without a readable case. Identity only when `identityVisible === true`. */
export function toCaseDetail(v: unknown): HospitalCaseDetail {
  if (!isObject(v)) throw badResponse()
  const summary = toCaseSummary(v.case)
  if (!summary) throw badResponse()
  const familyCancelReason = oneOf(v.familyCancelReason, FAMILY_CANCEL_REASONS)
  if (v.identityVisible !== true) return { case: summary, identityVisible: false, familyCancelReason }
  return { case: summary, identityVisible: true, identity: toIdentity(v), familyCancelReason }
}

/** A 204 (or any body): nothing to read. */
const noBody = (): null => null

const casePath = (caseId: string, action?: string): string =>
  `/care/hospital/cases/${encodeURIComponent(caseId)}${action ? `/${action}` : ''}`

export interface HospitalApi {
  list(section: CaseSection, signal?: AbortSignal): Promise<HospitalCaseList>
  detail(caseId: string, signal?: AbortSignal): Promise<HospitalCaseDetail>
  accept(caseId: string): Promise<HospitalCaseDetail>
  decline(caseId: string, reason?: string): Promise<void>
  dispatch(caseId: string): Promise<HospitalCaseDetail>
  arrived(caseId: string): Promise<HospitalCaseDetail>
  /** `reason` must be 1–200 characters after trimming; callers check first (the form does). */
  withdraw(caseId: string, reason: string): Promise<void>
  close(caseId: string, disposition: Disposition): Promise<HospitalCaseDetail>
}

/** The hospital endpoints for one signed-in staff member. */
export function createHospitalApi(api: CareApi, token: string): HospitalApi {
  const post = <T>(caseId: string, action: string, body: unknown, parse: (b: unknown) => T): Promise<T> =>
    api.request(casePath(caseId, action), { method: 'POST', token, body, parse })
  return {
    list: (section, signal) => api.request(`/care/hospital/cases?state=${section}`, { token, signal, parse: toCaseList }),
    detail: (caseId, signal) => api.request(casePath(caseId), { token, signal, parse: toCaseDetail }),
    accept: (caseId) => post(caseId, 'accept', {}, toCaseDetail),
    decline: async (caseId, reason) => {
      const trimmed = reason?.trim()
      await post(caseId, 'decline', trimmed ? { reason: trimmed } : {}, noBody)
    },
    dispatch: (caseId) => post(caseId, 'dispatch', {}, toCaseDetail),
    arrived: (caseId) => post(caseId, 'arrived', {}, toCaseDetail),
    withdraw: async (caseId, reason) => {
      await post(caseId, 'withdraw', { reason: reason.trim() }, noBody)
    },
    close: (caseId, disposition) => post(caseId, 'close', { disposition }, toCaseDetail),
  }
}
