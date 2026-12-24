/**
 * The InsideSync safety-incident contract as the web reads it (backend dto/safety and enums/safety). Every field the
 * backend may leave out is nullable here, so the UI has to handle its absence.
 */

export const HELPER_ANSWERS = ['ON_MY_WAY', 'ARRIVED', 'CANNOT', 'RESOLVED'] as const
/** What a helper can send (`HelperResponse` without NONE, which the backend refuses). */
export type HelperAnswer = (typeof HELPER_ANSWERS)[number]
/** What the backend reports back as this helper's answer. */
export type MyResponse = HelperAnswer | 'NONE'

export type IncidentStatus = 'RINGING' | 'FALLBACK_PROMPT' | 'IN_CALL' | 'ALERTED' | 'ACKNOWLEDGED' | 'ON_SCENE' | 'CLOSED'
export type IncidentOutcome = 'USER_OK' | 'HELP_REQUESTED' | 'RED_FLAG' | 'NO_ANSWER' | 'UNDETERMINED' | 'UNREACHABLE'
export type TriggerKind = 'HEART_RATE_HIGH' | 'HEART_RATE_LOW'
export type CloseReason = 'USER_OK' | 'USER_OK_LATE' | 'HELPER_RESOLVED' | 'HOSPITAL_HANDLED' | 'EXPIRED'

/** A device fix (`LocationDto`); times are ISO-8601 instants. */
export interface LocationFix {
  readonly lat: number
  readonly lng: number
  readonly accuracyM: number | null
  readonly capturedAt: string
}

export const MEDICAL_STATUSES = ['NONE', 'REQUESTED', 'ACCEPTED', 'DISPATCHED', 'ARRIVED', 'NO_HOSPITAL'] as const
/** Where the hospital request of an incident stands (`MedicalViewDto.status`). */
export type MedicalStatus = (typeof MEDICAL_STATUSES)[number]
export const CANNOT_REQUEST_REASONS = ['NOT_CONSENTED', 'NOT_ON_SCENE', 'ALREADY_OPEN', 'LIMIT_REACHED', 'INCIDENT_CLOSED'] as const
export type CannotRequestReason = (typeof CANNOT_REQUEST_REASONS)[number]
export const NO_HOSPITAL_REASONS = ['NO_AREA', 'NO_HOSPITAL_IN_AREA', 'ALL_DECLINED', 'EXPIRED', 'WITHDRAWN'] as const
export type NoHospitalReason = (typeof NO_HOSPITAL_REASONS)[number]
export const PROMPT_115_REASONS = ['NO_ACCEPT_YET', 'NO_HOSPITAL', 'HOSPITAL_WITHDREW', 'DISPATCH_LATE'] as const
export type Prompt115Reason = (typeof PROMPT_115_REASONS)[number]
/** Why the hospital request is sent (optional in the request body). */
export type HospitalRequestReason = 'ON_SCENE_ASSESSMENT' | 'RED_FLAG' | 'NO_RESPONDER'
export const HOSPITAL_CANCEL_REASONS = ['EMERGENCY_115_ARRIVED', 'NOT_NEEDED', 'OTHER'] as const
export type HospitalCancelReason = (typeof HOSPITAL_CANCEL_REASONS)[number]

/**
 * The hospital side of an incident as the family sees it (`MedicalViewDto`). A value the web does not know (sent by a
 * newer backend) reads as null; the UI must then show a neutral text, never one that looks like "all fine".
 */
export interface MedicalView {
  /** null: the backend sent a status this web does not know. */
  readonly status: MedicalStatus | null
  readonly canRequestHospital: boolean
  /** null: none sent, or one this web does not know (`cannotRequestReasonRaw` tells the two apart). */
  readonly cannotRequestReason: CannotRequestReason | null
  readonly cannotRequestReasonRaw: string | null
  readonly canCancel: boolean
  readonly requestsLeft: number | null
  readonly noHospitalReason: NoHospitalReason | null
  readonly requestedAt: string | null
  /** null until a hospital accepts. */
  readonly hospital: { readonly name: string; readonly phone: string | null } | null
  readonly acceptedAt: string | null
  readonly dispatchedAt: string | null
  readonly arrivedAt: string | null
  readonly prompt115: boolean
  readonly prompt115Reason: Prompt115Reason | null
  readonly emergencyCalledAt: string | null
}

/** One person of the Health Circle who was alerted, and their answer (null: one this web does not know). */
export interface HelperEntry {
  readonly displayName: string | null
  readonly response: MyResponse | null
  readonly respondedAt: string | null
  readonly isMe: boolean
}

/** One incident this helper was alerted for (`WatchedIncidentDto`): open, or closed in the last 30 minutes. */
export interface WatchedIncident {
  readonly incidentId: string
  readonly wearerUserId: string | null
  readonly wearerDisplayName: string | null
  readonly status: IncidentStatus | null
  readonly outcome: IncidentOutcome | null
  readonly triggerKind: TriggerKind | null
  readonly detectedAt: string | null
  readonly alertedAt: string | null
  readonly acknowledgedAt: string | null
  readonly myResponse: MyResponse | null
  readonly address: string | null
  readonly homeLat: number | null
  readonly homeLng: number | null
  readonly lastLocation: LocationFix | null
  // Fields below come from the phase-2 backend; an older backend leaves them out (null, `canResolve` true).
  readonly wearerPhone: string | null
  readonly areaName: string | null
  readonly onSceneAt: string | null
  readonly closedAt: string | null
  /** null: not closed, or a reason this web does not know. */
  readonly closeReason: CloseReason | null
  readonly wearerSaysOkAt: string | null
  /** False when someone else is on scene and this helper is not, or when closed: "all is well" is then not offered. */
  readonly canResolve: boolean
  /** null: the backend sent no list (older backend). */
  readonly helpers: readonly HelperEntry[] | null
  /** null: the backend sent no hospital block (older backend); nothing about hospitals is shown then. */
  readonly medical: MedicalView | null
}

/** `POST /safety-incidents/{id}/helper-response` result (`HelperResponseResponse`). */
export interface HelperAnswerResult {
  readonly incidentId: string
  readonly status: IncidentStatus | null
  readonly closeReason: CloseReason | null
  readonly myResponse: MyResponse | null
}
