/**
 * Pure rules of the family view for phase 2: who else is coming, where the hospital request stands, when to push for
 * 115, and why an alert closed. A value this web does not know (a newer backend) always reads neutrally and keeps
 * 115 in view; it never reads as "all fine".
 */

import { displayName, shortTime } from '../incident'
import type { HelperEntry, HospitalRequestReason, MedicalView, MyResponse, WatchedIncident } from '../types'
import type { MedicalActionError } from '../watchStore'
import { MEDICAL_VI } from './medicalText'

const V = MEDICAL_VI

/** The accepting hospital's name, or "Bệnh viện" before one accepted (or after it withdrew). */
export const hospitalName = (m: MedicalView): string => m.hospital?.name ?? V.hospital.someHospital

const at = (iso: string | null): string => shortTime(iso) ?? V.hospital.unknownTime

export type MedicalTone = 'waiting' | 'progress' | 'alert'

export interface MedicalLine {
  readonly text: string
  /** `alert`: needs action now (115); `progress`: a hospital is on it; `waiting`: sent, nobody accepted yet. */
  readonly tone: MedicalTone
}

/** The one-line state of the hospital request, or null when none was ever sent (NONE). */
export function medicalLine(m: MedicalView, name: string): MedicalLine | null {
  switch (m.status) {
    case 'NONE': return null
    case 'REQUESTED': return { text: V.hospital.status.REQUESTED, tone: 'waiting' }
    case 'ACCEPTED': return { text: V.hospital.status.ACCEPTED(hospitalName(m), at(m.acceptedAt)), tone: 'progress' }
    case 'DISPATCHED': return { text: V.hospital.status.DISPATCHED(hospitalName(m), at(m.dispatchedAt)), tone: 'progress' }
    case 'ARRIVED': return { text: V.hospital.status.ARRIVED(hospitalName(m), at(m.arrivedAt)), tone: 'progress' }
    case 'NO_HOSPITAL':
      return { text: m.noHospitalReason ? V.hospital.noHospital[m.noHospitalReason](name) : V.hospital.noHospitalUnknown, tone: 'alert' }
    default: return { text: V.hospital.unknownStatus, tone: 'alert' }
  }
}

/**
 * Why "Báo bệnh viện" is not offered, or null when it is, or when the state line already says it (a request is open,
 * or the status is unknown). Only for NONE and NO_HOSPITAL.
 */
export function cannotRequestText(m: MedicalView, name: string): string | null {
  if (m.canRequestHospital) return null
  if (m.status !== 'NONE' && m.status !== 'NO_HOSPITAL') return null
  return m.cannotRequestReason ? V.hospital.cannotRequest[m.cannotRequestReason](name) : V.hospital.cannotRequestOther
}

/**
 * The red 115 strip text, or null when the backend does not ask for 115. With no hospital at all, the strip says why
 * (the same words the hospital block would use, so that block leaves its line out).
 */
export function prompt115Text(m: MedicalView, name: string): string | null {
  if (!m.prompt115) return null
  if (m.prompt115Reason === 'NO_HOSPITAL' && m.status === 'NO_HOSPITAL' && m.noHospitalReason) return V.hospital.noHospital[m.noHospitalReason](name)
  return m.prompt115Reason ? V.prompt115[m.prompt115Reason](hospitalName(m)) : V.prompt115Other
}

/** The hospital block's state line is already said by the red 115 strip. */
export const lineInStrip = (m: MedicalView): boolean => m.prompt115 && m.status === 'NO_HOSPITAL'

/** Whether a hospital holds the case: closing the alert then cancels it. An unknown status may hold it. */
export type HospitalHold = 'none' | 'waiting' | 'held' | 'unknown'

export function hospitalHold(m: MedicalView | null): HospitalHold {
  if (m === null) return 'none'
  switch (m.status) {
    case 'REQUESTED': return 'waiting'
    case 'ACCEPTED':
    case 'DISPATCHED':
    case 'ARRIVED': return 'held'
    case 'NONE':
    case 'NO_HOSPITAL': return 'none'
    default: return 'unknown'
  }
}

export interface Milestone {
  readonly id: 'requested' | 'accepted' | 'dispatched' | 'arrived'
  readonly label: string
  /** HH:mm from the server. */
  readonly at: string
}

/** The hospital times the server sent, in order; missing ones are left out (never invented). */
export function milestones(m: MedicalView): Milestone[] {
  const all: { id: Milestone['id']; label: string; iso: string | null }[] = [
    { id: 'requested', label: V.hospital.requestedAt, iso: m.requestedAt },
    { id: 'accepted', label: V.hospital.acceptedAt, iso: m.acceptedAt },
    { id: 'dispatched', label: V.hospital.dispatchedAt, iso: m.dispatchedAt },
    { id: 'arrived', label: V.hospital.arrivedAt, iso: m.arrivedAt },
  ]
  return all.flatMap(({ id, label, iso }) => {
    const t = shortTime(iso)
    return t === null ? [] : [{ id, label, at: t }]
  })
}

/** Why this helper asks for a hospital (sent with the request; optional for the backend). */
export function hospitalRequestReason(i: Pick<WatchedIncident, 'myResponse' | 'outcome'>): HospitalRequestReason {
  if (i.myResponse === 'ARRIVED') return 'ON_SCENE_ASSESSMENT'
  if (i.outcome === 'RED_FLAG') return 'RED_FLAG'
  return 'NO_RESPONDER'
}

const RESPONSE_ORDER: Record<MyResponse, number> = { ARRIVED: 0, ON_MY_WAY: 1, RESOLVED: 2, NONE: 3, CANNOT: 4 }

export interface HelperRow {
  readonly key: string
  readonly name: string
  readonly response: MyResponse | null
  readonly label: string
  readonly at: string | null
  readonly isMe: boolean
}

/** The helpers, those there and on the way first; an unknown answer reads "Chưa rõ" and goes last. */
export function helperRows(helpers: readonly HelperEntry[]): HelperRow[] {
  return helpers
    .map((h, index) => ({ h, index }))
    .sort((a, b) => (a.h.response === null ? 9 : RESPONSE_ORDER[a.h.response]) - (b.h.response === null ? 9 : RESPONSE_ORDER[b.h.response]) || a.index - b.index)
    .map(({ h, index }) => ({
      key: `${index}`,
      name: h.isMe ? V.helpers.me : h.displayName?.trim() || V.helpers.someone,
      response: h.response,
      label: h.response === null ? V.helpers.unknown : V.helpers.response[h.response],
      at: h.response === null || h.response === 'NONE' ? null : shortTime(h.respondedAt),
      isMe: h.isMe,
    }))
}

/** Nobody has said they are on the way or there (known only when the backend sends the helpers list). */
export const nobodyComing = (i: Pick<WatchedIncident, 'helpers'>): boolean =>
  i.helpers !== null && !i.helpers.some((h) => h.response === 'ON_MY_WAY' || h.response === 'ARRIVED')

/** The 115 prompt or a hospital without anybody accepting: the card must stand out. */
export const needs115 = (i: Pick<WatchedIncident, 'medical'>): boolean => i.medical?.prompt115 === true

/**
 * Why a closed alert closed, true to the server's `closeReason`; an unknown or missing reason reads neutrally
 * (`null`: the caller keeps its plain "closed at" text).
 */
export function closeReasonText(i: WatchedIncident, time: string): string | null {
  const name = displayName(i)
  switch (i.closeReason) {
    case 'HELPER_RESOLVED': {
      const resolvers = (i.helpers ?? []).filter((h) => h.response === 'RESOLVED' && !h.isMe && h.displayName?.trim())
      return resolvers.length === 1
        ? V.closed.helperResolvedBy(resolvers[0].displayName?.trim() ?? V.helpers.someone, time)
        : V.closed.reason.HELPER_RESOLVED(name, time)
    }
    case 'HOSPITAL_HANDLED':
      return i.medical?.hospital ? V.closed.hospitalHandled(i.medical.hospital.name, time) : V.closed.reason.HOSPITAL_HANDLED(name, time)
    case 'USER_OK':
    case 'USER_OK_LATE':
    case 'EXPIRED':
      return V.closed.reason[i.closeReason](name, time)
    default: return null
  }
}

/** A refused hospital action in words: the backend's reason when it gave one, never a bare "failed". */
export function actionErrorText(error: MedicalActionError, name: string): string {
  switch (error.kind) {
    case 'notConsented': return V.action.notConsented(name)
    case 'notAllowed': return error.reason ? V.hospital.cannotRequest[error.reason](name) : V.hospital.cannotRequestOther
    case 'rejected': return V.action.rejected
    case 'notFound': return V.action.notFound
    case 'failed': return V.action.failed
  }
}
