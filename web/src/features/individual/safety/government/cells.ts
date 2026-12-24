/**
 * What each table cell of the government view says. Pure, and with no arithmetic: a number is shown as sent, a hidden
 * cell is never filled, and a total is the backend's total (plan section 4.4, section 8 row 12).
 *
 * - Day not computed (`computed = false`): "—", read out "Chưa có số liệu", whatever the cell holds.
 * - Computed and null: "Đã ẩn", never "< 5": the backend also hides a large cell when it would reveal a small one.
 *   A hidden median says "Không đủ ca".
 * - A number (0 included): the number.
 * - Total with `atLeast`: "ít nhất N".
 */

import { SAFETY_LOCALE } from '../text'
import { GOV_VI } from './governmentText'
import type { AreaDay, DayField, PeriodTotal } from './governmentTypes'

export type CellKind = 'number' | 'suppressed' | 'notComputed'

export interface CellView {
  readonly kind: CellKind
  /** What the cell shows. */
  readonly text: string
  /** What a screen reader says instead, when it differs from `text`; null otherwise. */
  readonly spoken: string | null
}

// Up to 20 fraction digits: a median of 7.25 shows as 7,25, never rounded.
const numberFormat = new Intl.NumberFormat(SAFETY_LOCALE, { maximumFractionDigits: 20, useGrouping: true })

/** `1.234` (vi-VN). */
export const numberText = (n: number): string => numberFormat.format(n)

const NOT_COMPUTED: CellView = { kind: 'notComputed', text: GOV_VI.cell.notComputed, spoken: GOV_VI.cell.notComputedSpoken }

const SUPPRESSED: CellView = { kind: 'suppressed', text: GOV_VI.cell.suppressed, spoken: null }
const MEDIAN_HIDDEN: CellView = { kind: 'suppressed', text: GOV_VI.cell.medianHidden, spoken: GOV_VI.cell.medianHiddenSpoken }

/** The cell of `field` on `day`. */
export function dayCell(day: AreaDay, field: DayField): CellView {
  if (!day.computed) return NOT_COMPUTED
  const v = day[field]
  if (v === null && field === 'medianMinutesToFirstResponder') return MEDIAN_HIDDEN
  if (v === null) return SUPPRESSED
  return { kind: 'number', text: numberText(v), spoken: null }
}

/** A period total: the backend's value, "ít nhất N" when a cell was hidden or not computed. */
export function totalCell(total: PeriodTotal): CellView {
  const n = numberText(total.value)
  return { kind: 'number', text: total.atLeast ? GOV_VI.cell.atLeast(n) : n, spoken: null }
}
