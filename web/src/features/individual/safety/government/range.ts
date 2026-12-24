/**
 * Calendar-day rules of the government view: what a day key is, "yesterday" in Vietnam, and whether a range can be
 * asked for. Days are `YYYY-MM-DD` strings in the backend's zone (Asia/Ho_Chi_Minh), never the browser's zone.
 * Only calendar arithmetic lives here; no figure is ever computed on the client.
 */

import type { DayKey } from './governmentTypes'

/** The zone the backend counts days in (`stats.zone`). */
export const STATS_ZONE = 'Asia/Ho_Chi_Minh'
/** The longest range the backend answers, in days, both ends counted. */
export const MAX_RANGE_DAYS = 31

const DAY_MS = 86_400_000
const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/

/** Midnight UTC of a day key, or null when it is not a real calendar day (`2026-02-30`). */
function utcMidnight(day: string): number | null {
  const m = DAY_KEY.exec(day)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const t = Date.UTC(y, mo - 1, d)
  const back = new Date(t)
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : null
}

export const isDayKey = (v: unknown): v is DayKey => typeof v === 'string' && utcMidnight(v) !== null

const keyOf = (t: number): DayKey => new Date(t).toISOString().slice(0, 10)

/** The day `n` days after `day` (before, for a negative `n`). */
export function addDays(day: DayKey, n: number): DayKey {
  const t = utcMidnight(day)
  if (t === null) throw new RangeError(`Not a day: ${day}`)
  return keyOf(t + n * DAY_MS)
}

/** Days from `from` to `to`, both counted (1 for the same day; 0 or less when `to` is before `from`). */
export function daysInRange(from: DayKey, to: DayKey): number {
  const a = utcMidnight(from)
  const b = utcMidnight(to)
  if (a === null || b === null) throw new RangeError(`Not a day: ${from} / ${to}`)
  return Math.round((b - a) / DAY_MS) + 1
}

const zoneDay = new Intl.DateTimeFormat('en-US', { timeZone: STATS_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })

/** The calendar day in Vietnam at the instant `nowMs`. */
export function vietnamDay(nowMs: number): DayKey {
  const parts = Object.fromEntries(zoneDay.formatToParts(nowMs).map((p) => [p.type, p.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

/** Yesterday in Vietnam at `nowMs`: the latest day with figures before the backend says otherwise. */
export const vietnamYesterday = (nowMs: number): DayKey => addDays(vietnamDay(nowMs), -1)

export type RangeProblem = 'missing' | 'order' | 'tooLate' | 'tooLong'

/** Why `from`..`to` cannot be asked for, or null when it can. `latest` is the last day allowed (`dataThrough`). */
export function rangeProblem(from: string, to: string, latest: DayKey): RangeProblem | null {
  if (!isDayKey(from) || !isDayKey(to)) return 'missing'
  if (from > to) return 'order'
  if (to > latest) return 'tooLate'
  if (daysInRange(from, to) > MAX_RANGE_DAYS) return 'tooLong'
  return null
}

/** `22/12/2026` for `2026-12-22` (read from the key itself, so no zone can shift it). */
export function dayText(day: DayKey): string {
  const m = DAY_KEY.exec(day)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : day
}
