/** Pure rules of the hospital view: what a case offers, how lists are ordered, and how times and places read. */

import { REASON_MAX_LENGTH } from './hospitalApi'
import { HOSPITAL_VI } from './hospitalText'
import type { CaseAction, CaseLocationFix, CasePosition, CaseSection, CaseState, HospitalCaseSummary } from './hospitalTypes'

const SECOND_MS = 1_000
const MINUTE_S = 60
const HOUR_MIN = 60
const DAY_MIN = 24 * HOUR_MIN

/** Reads a server instant (ms), or null when missing or unreadable. */
export const instantMs = (iso: string | null): number | null => {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}

/** The buttons a case offers in its state (plan 4.3). An unknown state offers none. */
export function actionsFor(state: CaseState | null): readonly CaseAction[] {
  switch (state) {
    case 'OPEN': return ['accept', 'decline']
    case 'ACCEPTED': return ['dispatch', 'arrived', 'withdraw']
    case 'DISPATCHED': return ['arrived', 'withdraw']
    case 'ARRIVED': return ['close']
    default: return []
  }
}

/** States in which this hospital holds the case (identity may be shown). */
export const isHeld = (state: CaseState | null): boolean => state === 'ACCEPTED' || state === 'DISPATCHED' || state === 'ARRIVED'

/** A state that has ended (closed, cancelled, withdrawn). */
export const isEnded = (state: CaseState | null): boolean => state === 'CLOSED' || state === 'CANCELLED' || state === 'WITHDRAWN'

/** Something on the case needs the staff's attention now (shown first, with a marked edge). */
export const needsAttention = (c: HospitalCaseSummary): boolean =>
  c.state === null || c.dispatchOverdue || c.cancelledByFamily || c.wearerSaysOk || c.prompt115 || c.emergencyCalled

const HELD_ORDER: Readonly<Record<string, number>> = { ACCEPTED: 0, DISPATCHED: 1, ARRIVED: 2 }

/** Order within a list, most urgent first; ties keep the backend's order (stable sort, no jumping between polls). */
export function sortCases(section: CaseSection, cases: readonly HospitalCaseSummary[]): HospitalCaseSummary[] {
  const requested = (c: HospitalCaseSummary) => instantMs(c.requestedAt) ?? Infinity
  const list = [...cases]
  switch (section) {
    case 'open':
      // Waiting longest first; a case marked for 115 or with an unknown state comes before the rest.
      return list.sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)) || requested(a) - requested(b))
    case 'mine':
      return list.sort((a, b) =>
        Number(needsAttention(b)) - Number(needsAttention(a))
        || (HELD_ORDER[a.state ?? ''] ?? -1) - (HELD_ORDER[b.state ?? ''] ?? -1)
        || requested(a) - requested(b))
    case 'closed': {
      const ended = (c: HospitalCaseSummary) => instantMs(c.closedAt) ?? instantMs(c.requestedAt) ?? -Infinity
      return list.sort((a, b) => ended(b) - ended(a))
    }
  }
}

/** "45 giây", "12 phút", "1 giờ 5 phút", "2 ngày". A time in the future (clock skew) reads as 0 seconds. */
export function durationText(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / SECOND_MS)
  if (s < MINUTE_S) return HOSPITAL_VI.elapsed.seconds(s)
  const min = Math.floor(s / MINUTE_S)
  if (min < HOUR_MIN) return HOSPITAL_VI.elapsed.minutes(min)
  if (min < DAY_MIN) return HOSPITAL_VI.elapsed.hours(Math.floor(min / HOUR_MIN), min % HOUR_MIN)
  return HOSPITAL_VI.elapsed.days(Math.floor(min / DAY_MIN))
}

/** How long a case has waited, measured on the server's clock (`serverNowMs`), or null without a request time. */
export const waitedText = (c: Pick<HospitalCaseSummary, 'requestedAt'>, serverNowMs: number): string | null => {
  const at = instantMs(c.requestedAt)
  return at === null ? null : HOSPITAL_VI.card.waited(durationText(serverNowMs - at))
}

export const distanceText = (km: number | null): string => (km === null ? HOSPITAL_VI.card.noDistance : HOSPITAL_VI.card.distance(km))
export const areaText = (area: string | null): string => area?.trim() || HOSPITAL_VI.card.noArea
export const stateText = (c: Pick<HospitalCaseSummary, 'state'>): string => HOSPITAL_VI.state[c.state ?? 'unknown']
export const outcomeText = (c: Pick<HospitalCaseSummary, 'outcome'>): string => HOSPITAL_VI.outcome[c.outcome ?? 'unknown']
export const triggerText = (c: Pick<HospitalCaseSummary, 'triggerKind' | 'outcome'>): string =>
  HOSPITAL_VI.trigger[c.triggerKind ?? (c.outcome === 'HELP_REQUESTED' ? 'helpPressed' : 'unknown')]
export const ageText = (c: Pick<HospitalCaseSummary, 'ageBand'>): string => HOSPITAL_VI.age[c.ageBand ?? 'unknown']

export type FlagKey = 'cancelledByFamily' | 'dispatchOverdue' | 'wearerSaysOk' | 'emergencyCalled' | 'prompt115' | 'helperOnScene'
export type FlagTone = 'bad' | 'warn' | 'info'

/** The flags set on a case, most important first, with how loud each is. */
export function flagsOf(c: HospitalCaseSummary): ReadonlyArray<{ readonly key: FlagKey; readonly tone: FlagTone }> {
  const all: ReadonlyArray<{ readonly key: FlagKey; readonly tone: FlagTone }> = [
    { key: 'cancelledByFamily', tone: 'bad' },
    { key: 'dispatchOverdue', tone: 'bad' },
    { key: 'wearerSaysOk', tone: 'warn' },
    { key: 'emergencyCalled', tone: 'warn' },
    { key: 'prompt115', tone: 'warn' },
    { key: 'helperOnScene', tone: 'info' },
  ]
  return all.filter((f) => c[f.key])
}

/** A Google Maps link to a position (no key needed). Directions for home, a pin for the last fix. */
export const directionsLink = (p: CasePosition): string => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`
export const pinLink = (p: CasePosition): string => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`

/** A phone number as a `tel:` link (spaces and dots dropped, a leading + kept), or null when nothing dialable is left. */
export const telLink = (phone: string): string | null => {
  const digits = phone.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '')
  return /\d/.test(digits) ? `tel:${digits}` : null
}

/** "cập nhật 3 phút trước, sai số khoảng 30 m", or null when the fix has no readable time. */
export const fixMeta = (fix: CaseLocationFix, serverNowMs: number): string | null => {
  const at = instantMs(fix.capturedAt)
  if (at === null) return null
  const accuracy = fix.accuracyM === null ? null : Math.round(fix.accuracyM)
  return HOSPITAL_VI.detail.lastMeta(`${durationText(serverNowMs - at)} trước`, accuracy)
}

/** The id of a card's "Mở ca" button, so focus can come back to it when the detail closes. */
export const openButtonId = (caseId: string): string => `hsOpen-${caseId}`

/** Why a withdraw reason is not accepted (empty after trimming, or too long), or null when it is. */
export function withdrawReasonError(reason: string): string | null {
  const trimmed = reason.trim()
  if (trimmed === '') return HOSPITAL_VI.withdraw.missing
  if (trimmed.length > REASON_MAX_LENGTH) return HOSPITAL_VI.withdraw.tooLong(REASON_MAX_LENGTH)
  return null
}
