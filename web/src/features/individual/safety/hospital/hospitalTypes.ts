/**
 * The hospital case contract as the web reads it (plan section 4.3, `HospitalCaseSummaryDto`, `HospitalCaseDetailDto`).
 * Every enum is nullable: a value a newer backend adds reads as unknown (shown with neutral words), never as a crash
 * and never as "all fine".
 *
 * Privacy: identity (name, phone, address, place, people on scene) exists in the type only inside `CaseIdentity`, and a
 * `HospitalCaseDetail` carries one only when the backend said `identityVisible === true`.
 */

export const CASE_SECTIONS = ['open', 'mine', 'closed'] as const
/** The three lists: waiting to be taken, taken by this hospital, finished in the last 24 hours. */
export type CaseSection = (typeof CASE_SECTIONS)[number]

export const CASE_STATES = ['OPEN', 'ACCEPTED', 'DISPATCHED', 'ARRIVED', 'CLOSED', 'CANCELLED', 'WITHDRAWN'] as const
export type CaseState = (typeof CASE_STATES)[number]

export const CASE_TRIGGERS = ['HEART_RATE_HIGH', 'HEART_RATE_LOW'] as const
export type CaseTrigger = (typeof CASE_TRIGGERS)[number]

export const CASE_OUTCOMES = ['HELP_REQUESTED', 'RED_FLAG', 'NO_ANSWER', 'UNDETERMINED', 'UNREACHABLE'] as const
export type CaseOutcome = (typeof CASE_OUTCOMES)[number]

export const AGE_BANDS = ['UNDER_60', '60_69', '70_79', '80_PLUS'] as const
export type AgeBand = (typeof AGE_BANDS)[number]

export const DISPOSITIONS = ['TREATED_ON_SITE', 'TRANSPORTED', 'NOT_NEEDED'] as const
/** How the hospital closed a case. */
export type Disposition = (typeof DISPOSITIONS)[number]

export const FAMILY_CANCEL_REASONS = ['EMERGENCY_115_ARRIVED', 'NOT_NEEDED', 'OTHER'] as const
export type FamilyCancelReason = (typeof FAMILY_CANCEL_REASONS)[number]

/** Everything a hospital may see before it takes a case (`HospitalCaseSummaryDto`). No name, no address, no phone. */
export interface HospitalCaseSummary {
  readonly caseId: string
  /** Null for a state this web does not know yet. */
  readonly state: CaseState | null
  readonly areaName: string | null
  /** Whole kilometres from home, rounded by the backend; null when unknown. */
  readonly approxDistanceKm: number | null
  readonly triggerKind: CaseTrigger | null
  readonly outcome: CaseOutcome | null
  readonly ageBand: AgeBand | null
  readonly requestedAt: string | null
  readonly helperOnScene: boolean
  readonly prompt115: boolean
  readonly emergencyCalled: boolean
  readonly acceptedAt: string | null
  readonly dispatchedAt: string | null
  readonly arrivedAt: string | null
  readonly closedAt: string | null
  readonly dispatchOverdue: boolean
  readonly wearerSaysOk: boolean
  readonly cancelledByFamily: boolean
  readonly disposition: Disposition | null
}

export interface CasePosition {
  readonly lat: number
  readonly lng: number
}

export interface CaseLocationFix extends CasePosition {
  readonly accuracyM: number | null
  readonly capturedAt: string | null
}

export interface CasePerson {
  readonly displayName: string
  readonly phone: string | null
}

export interface CasePlace {
  readonly addressLine: string | null
  readonly areaName: string | null
  readonly home: CasePosition | null
  readonly lastLocation: CaseLocationFix | null
}

/** Who and where: only after this hospital took the case (or closed it less than 24 hours ago). */
export interface CaseIdentity {
  readonly wearer: CasePerson | null
  readonly place: CasePlace | null
  /** People of the Health Circle who said they are there. */
  readonly helpersOnScene: readonly CasePerson[]
}

/** `GET /care/hospital/cases/{caseId}` and the actions that answer with a case. */
export type HospitalCaseDetail =
  | {
    readonly case: HospitalCaseSummary
    readonly identityVisible: true
    readonly identity: CaseIdentity
    readonly familyCancelReason: FamilyCancelReason | null
  }
  | {
    readonly case: HospitalCaseSummary
    readonly identityVisible: false
    readonly familyCancelReason: FamilyCancelReason | null
  }

/** `GET /care/hospital/cases?state=…`. */
export interface HospitalCaseList {
  readonly organizationName: string | null
  /** The backend's clock when it answered (ms), for waiting times that do not depend on this computer's clock. */
  readonly serverTimeMs: number | null
  readonly cases: readonly HospitalCaseSummary[]
}

/** The buttons of a case. */
export type CaseAction = 'accept' | 'decline' | 'dispatch' | 'arrived' | 'withdraw' | 'close'
