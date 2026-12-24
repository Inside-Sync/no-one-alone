/**
 * `GET /care/government/summary` (plan section 4.4) on the shared InsideSync client.
 *
 * The request carries `from` and `to` only, or nothing for the backend's default range. The response is checked
 * strictly: anything that does not fit (a missing figure, a string where a count belongs, a shown area without totals,
 * a missing `synthetic` flag) is a `badResponse` error, never read as zero. A hidden area keeps no figures even if the
 * backend sent some.
 */

import type { CareApi } from '../shared/careApi'
import { badResponse, isObject, oneOf, str, type JsonObject } from '../shared/http'
import {
  HIDDEN_REASONS,
  type AreaDay, type AreaSummary, type AreaTotals, type DayKey, type DayRange, type GovernmentSummary, type PeriodTotal,
} from './governmentTypes'
import { isDayKey } from './range'

export const SUMMARY_PATH = '/care/government/summary'

/** The request path: no parameter for the default range, else exactly `from` and `to`. */
export function summaryPath(range: DayRange | null): string {
  if (range === null) return SUMMARY_PATH
  const params = new URLSearchParams({ from: range.from, to: range.to })
  return `${SUMMARY_PATH}?${params.toString()}`
}

const fail = (): never => { throw badResponse() }

const day = (v: unknown): DayKey => (isDayKey(v) ? v : fail())
const bool = (v: unknown): boolean => (typeof v === 'boolean' ? v : fail())
const text = (v: unknown): string => str(v) ?? fail()
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
/** A count: a whole number from 0. */
const count = (v: unknown): number => (isCount(v) ? v : fail())
/** A count or null (hidden); the key must be present (`@JsonInclude(ALWAYS)`). */
const countOrNull = (o: JsonObject, key: string): number | null => {
  if (!(key in o)) return fail()
  const v = o[key]
  return v === null ? null : count(v)
}
/** Minutes: a finite number from 0 (a median may be a half), or null. */
const minutesOrNull = (o: JsonObject, key: string): number | null => {
  if (!(key in o)) return fail()
  const v = o[key]
  return v === null ? null : typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fail()
}
const positive = (v: unknown): number => (isCount(v) && v > 0 ? v : fail())

function toDay(v: unknown): AreaDay {
  if (!isObject(v)) return fail()
  return {
    date: day(v.date),
    computed: bool(v.computed),
    alerted: countOrNull(v, 'alerted'),
    needHelp: countOrNull(v, 'needHelp'),
    unreachable: countOrNull(v, 'unreachable'),
    hospitalRequested: countOrNull(v, 'hospitalRequested'),
    hospitalAccepted: countOrNull(v, 'hospitalAccepted'),
    medianMinutesToFirstResponder: minutesOrNull(v, 'medianMinutesToFirstResponder'),
  }
}

function toTotal(v: unknown): PeriodTotal {
  if (!isObject(v)) return fail()
  return { value: count(v.value), atLeast: bool(v.atLeast) }
}

function toTotals(v: unknown): AreaTotals {
  if (!isObject(v)) return fail()
  return {
    alerted: toTotal(v.alerted),
    needHelp: toTotal(v.needHelp),
    unreachable: toTotal(v.unreachable),
    hospitalRequested: toTotal(v.hospitalRequested),
    hospitalAccepted: toTotal(v.hospitalAccepted),
  }
}

function toArea(v: unknown): AreaSummary {
  if (!isObject(v)) return fail()
  const areaId = text(v.areaId)
  const areaName = text(v.areaName)
  if (bool(v.hidden)) {
    // Whatever else came with a hidden area is dropped here, so no figure of it can reach the screen.
    return { areaId, areaName, hidden: true, hiddenReason: oneOf(v.hiddenReason, HIDDEN_REASONS) }
  }
  if (!Array.isArray(v.days)) return fail()
  return { areaId, areaName, hidden: false, days: v.days.map(toDay), totals: toTotals(v.totals) }
}

/** Reads a summary body; throws `badResponse` when anything does not fit section 4.4. */
export function toGovernmentSummary(v: unknown): GovernmentSummary {
  if (!isObject(v) || !isObject(v.organization) || !Array.isArray(v.areas)) return fail()
  const from = day(v.from)
  const to = day(v.to)
  if (from > to) return fail()
  return {
    organization: { id: text(v.organization.id), name: text(v.organization.name) },
    from,
    to,
    dataThrough: day(v.dataThrough),
    suppressedBelow: positive(v.suppressedBelow),
    minEnrolledPerArea: positive(v.minEnrolledPerArea),
    synthetic: bool(v.synthetic),
    areas: v.areas.map(toArea),
  }
}

/** Loads the area figures for `range` (null: the backend's default range). */
export function fetchGovernmentSummary(api: CareApi, token: string, range: DayRange | null, signal?: AbortSignal): Promise<GovernmentSummary> {
  return api.request(summaryPath(range), { token, signal, parse: toGovernmentSummary })
}
