/** Which hospital case an alert on the map is, and what this hospital can do about it. */

import { isHeld } from '../hospitalRules'
import type { ActionInput, PendingAction, SectionData } from '../hospitalStore'
import type { HospitalCaseSummary } from '../hospitalTypes'
import type { ConnectedAccount } from './accounts'

/** This hospital's cases and actions, as the map needs them. */
export interface CaseDesk {
  readonly open: SectionData
  readonly mine: SectionData
  readonly pending: PendingAction | null
  /** The lists cannot be refreshed: what is shown may be old, so no button sends anything. */
  readonly locked: boolean
  readonly onAction: (caseId: string, input: ActionInput) => void
  readonly onOpen: (caseId: string) => void
}

export type AccountCase =
  /** Waiting for a hospital, or held by this one: its buttons are offered. */
  | { readonly kind: 'case'; readonly c: HospitalCaseSummary }
  /** Another hospital has it. */
  | { readonly kind: 'taken'; readonly hospital: string; readonly acceptedAt: string | null }
  | { readonly kind: 'noHospital' }
  /** Asked of hospitals, but not in this one's lists (declined, or never sent here). */
  | { readonly kind: 'notHere' }
  | { readonly kind: 'checking' }

const timesSeen = (times: readonly (string | null)[]): Map<string, number> => {
  const seen = new Map<string, number>()
  for (const t of times) if (t !== null) seen.set(t, (seen.get(t) ?? 0) + 1)
  return seen
}

/**
 * The case of every account whose alert was sent to hospitals, by account id. The backend names no case on an incident,
 * but both carry the time of the same request row, to the microsecond. A time that is not unique on both sides matches
 * nothing: a button on the wrong person would be worse than no button.
 */
export function accountCases(accounts: readonly ConnectedAccount[], open: SectionData, mine: SectionData): ReadonlyMap<string, AccountCase> {
  const held = new Set(mine.cases.map((c) => c.caseId))
  const cases = [...mine.cases, ...open.cases.filter((c) => !held.has(c.caseId))]
  const asked = accounts.filter((a) => a.alert !== null && a.request !== null)
  const caseTimes = timesSeen(cases.map((c) => c.requestedAt))
  const accountTimes = timesSeen(asked.map((a) => a.request?.requestedAt ?? null))
  const isLoaded = open.loadedAt !== null && mine.loadedAt !== null

  const caseOf = (a: ConnectedAccount): AccountCase => {
    const at = a.request?.requestedAt ?? null
    const hospital = a.request?.hospital ?? null
    const isUnique = at !== null && caseTimes.get(at) === 1 && accountTimes.get(at) === 1
    const c = isUnique ? cases.find((x) => x.requestedAt === at) : undefined
    // The two lists are polled apart: a case still "waiting" here may already have been taken.
    if (c && !(c.state === 'OPEN' && hospital !== null)) return { kind: 'case', c }
    if (hospital !== null) return { kind: 'taken', hospital, acceptedAt: a.request?.acceptedAt ?? null }
    if (a.request?.status === 'NO_HOSPITAL') return { kind: 'noHospital' }
    return { kind: isLoaded ? 'notHere' : 'checking' }
  }
  return new Map(asked.map((a) => [a.id, caseOf(a)]))
}

/** Whether a hospital (this one or another) is already on it. */
export const isHandled = (v: AccountCase | undefined): boolean =>
  v?.kind === 'taken' || (v?.kind === 'case' && isHeld(v.c.state))
