/** Pure rules of the Safety calls tab: what an incident means, which answers it offers, its steps and its place. */

import { EMERGENCY_NUMBER, SAFETY_LOCALE, VI } from './text'
import type { HelperAnswer, LocationFix, WatchedIncident } from './types'

export { EMERGENCY_NUMBER }

/** The emergency call link (Vietnam's ambulance number). */
export const EMERGENCY_TEL = `tel:${EMERGENCY_NUMBER}`

const MINUTE_MS = 60_000
const HOUR_MIN = 60
const DAY_MIN = 24 * HOUR_MIN

export const displayName = (i: Pick<WatchedIncident, 'wearerDisplayName'>): string => i.wearerDisplayName?.trim() || VI.incident.fallbackName

/** Why this helper was alerted, in plain words (from the call outcome; a missing or new outcome reads neutrally). */
export const reasonText = (i: Pick<WatchedIncident, 'outcome'>): string => (i.outcome ? VI.incident.reason[i.outcome] : VI.incident.reason.unknown)

export const triggerText = (i: Pick<WatchedIncident, 'triggerKind'>): string => VI.incident.trigger[i.triggerKind ?? 'unknown']

/** Nobody has taken the alert yet: it must stand out. */
export const needsSomeone = (i: Pick<WatchedIncident, 'status'>): boolean => i.status === 'ALERTED'

/** A server instant in ms, or null when missing or unreadable. */
export const instantMs = (iso: string | null): number | null => {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}
const time = instantMs

/** When the incident started for this helper: alerted, else detected (ms), or null. */
export const startedAt = (i: Pick<WatchedIncident, 'alertedAt' | 'detectedAt'>): number | null => time(i.alertedAt) ?? time(i.detectedAt)

/** Newest first; incidents without a time go last. */
export const newestFirst = (list: readonly WatchedIncident[]): WatchedIncident[] =>
  [...list].sort((a, b) => (startedAt(b) ?? -Infinity) - (startedAt(a) ?? -Infinity))

const clockFormat = new Intl.DateTimeFormat(SAFETY_LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const shortFormat = new Intl.DateTimeFormat(SAFETY_LOCALE, { hour: '2-digit', minute: '2-digit', hour12: false })

/** `21:40:05` (vi-VN, 24 h). */
export const clockText = (ms: number): string => clockFormat.format(ms)
/** `21:40` for a server instant, or null when missing or unreadable. */
export const shortTime = (iso: string | null): string | null => {
  const t = time(iso)
  return t === null ? null : shortFormat.format(t)
}

/** "vừa xong", "12 phút trước", "1 giờ 5 phút trước", "2 ngày trước". A time in the future (clock skew) reads as now. */
export function elapsedText(fromMs: number, nowMs: number): string {
  const min = Math.floor(Math.max(0, nowMs - fromMs) / MINUTE_MS)
  if (min < 1) return VI.elapsed.now
  if (min < HOUR_MIN) return VI.elapsed.minutes(min)
  if (min < DAY_MIN) return VI.elapsed.hours(Math.floor(min / HOUR_MIN), min % HOUR_MIN)
  return VI.elapsed.days(Math.floor(min / DAY_MIN))
}

/**
 * The answers this helper can give now. Before answering: all four. On the way: arrived, cannot, all is well. There:
 * all is well. Cannot come: they may still go, or may have checked another way. A closed incident offers none.
 * "All is well" is left out when the backend says this helper may not close it (`canResolve`: someone else is there).
 */
export function answersFor(i: Pick<WatchedIncident, 'status' | 'myResponse'> & Partial<Pick<WatchedIncident, 'canResolve'>>): HelperAnswer[] {
  if (i.status === 'CLOSED') return []
  const all = byResponse(i.myResponse)
  return i.canResolve === false ? all.filter((a) => a !== 'RESOLVED') : all
}

function byResponse(myResponse: WatchedIncident['myResponse']): HelperAnswer[] {
  switch (myResponse) {
    case 'ON_MY_WAY': return ['ARRIVED', 'CANNOT', 'RESOLVED']
    case 'ARRIVED': return ['RESOLVED']
    case 'CANNOT': return ['ON_MY_WAY', 'RESOLVED']
    case 'RESOLVED': return []
    default: return ['ON_MY_WAY', 'ARRIVED', 'CANNOT', 'RESOLVED']
  }
}

/**
 * Someone looking on who was not alerted (the backend's demo view for an admin): the helpers list is there and none of
 * them is this account. The backend refuses their answers, so the card offers none.
 */
export const isObserver = (i: Pick<WatchedIncident, 'helpers'>): boolean => i.helpers !== null && !i.helpers.some((h) => h.isMe)

/** The helper's own last answer, when there is one. */
export const myAnswer = (i: Pick<WatchedIncident, 'myResponse'>): HelperAnswer | null =>
  i.myResponse && i.myResponse !== 'NONE' ? i.myResponse : null

export interface Step {
  readonly id: 'trigger' | 'call' | 'alerted' | 'help'
  readonly label: string
  readonly detail: string | null
  /** A time from the server (HH:mm), never an invented one. */
  readonly at: string | null
  readonly done: boolean
}

/**
 * Heart-rate alert -> AI call -> Health Circle alerted -> someone on the way / there / resolved, from the fields that
 * exist. The backend sends no call time, so the call step has none. `onSceneAt` (phase 2) marks "someone is there"
 * also on a closed alert.
 */
export function stepsOf(i: WatchedIncident, resolvedByMe = false): Step[] {
  const alerted = i.alertedAt !== null || i.status === 'ALERTED' || i.status === 'ACKNOWLEDGED' || i.status === 'ON_SCENE' || i.onSceneAt !== null
  const help: Step = resolvedByMe
    ? { id: 'help', label: VI.steps.resolved, detail: null, at: null, done: true }
    : i.status === 'ON_SCENE' || i.onSceneAt !== null
      ? { id: 'help', label: VI.steps.onScene, detail: null, at: shortTime(i.onSceneAt), done: true }
      : i.status === 'ACKNOWLEDGED' || i.acknowledgedAt !== null
        ? { id: 'help', label: VI.steps.onTheWay, detail: null, at: shortTime(i.acknowledgedAt), done: true }
        : { id: 'help', label: VI.steps.onTheWay, detail: VI.steps.waiting, at: null, done: false }
  // A missing trigger is never shown as a heart alert.
  if (i.triggerKind === null && i.outcome === 'HELP_REQUESTED') {
    return [
      { id: 'trigger', label: VI.steps.helpPressed, detail: null, at: shortTime(i.detectedAt), done: true },
      { id: 'alerted', label: VI.steps.alerted, detail: null, at: shortTime(i.alertedAt), done: alerted },
      help,
    ]
  }
  const trigger = i.triggerKind === null ? VI.steps.triggerUnknown : VI.steps.trigger
  return [
    { id: 'trigger', label: trigger, detail: triggerText(i), at: shortTime(i.detectedAt), done: true },
    { id: 'call', label: VI.steps.call, detail: i.outcome ? VI.steps.callDetail[i.outcome] : null, at: null, done: true },
    { id: 'alerted', label: VI.steps.alerted, detail: null, at: shortTime(i.alertedAt), done: alerted },
    help,
  ]
}

export interface Position { readonly lat: number; readonly lng: number }

export interface Place {
  readonly address: string | null
  readonly home: Position | null
  readonly last: LocationFix | null
  /** Where to centre a map or point a link: the last known position, else home. */
  readonly best: Position | null
}

export function placeOf(i: WatchedIncident): Place {
  const home = i.homeLat !== null && i.homeLng !== null ? { lat: i.homeLat, lng: i.homeLng } : null
  const last = i.lastLocation
  return { address: i.address?.trim() || null, home, last, best: last ? { lat: last.lat, lng: last.lng } : home }
}

/** A Google Maps search link for a position (no key needed). */
export const mapsLink = (p: Position): string => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`

/** Rounded accuracy in metres, or null when unknown. */
export const accuracyOf = (fix: LocationFix): number | null => (fix.accuracyM === null ? null : Math.round(fix.accuracyM))

/** Age of a fix in words, or null when its time is unreadable. */
export const fixAge = (fix: LocationFix, nowMs: number): string | null => {
  const t = time(fix.capturedAt)
  return t === null ? null : elapsedText(t, nowMs)
}
