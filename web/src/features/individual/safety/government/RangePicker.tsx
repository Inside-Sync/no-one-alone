'use client'

import { useState, type FormEvent } from 'react'
import { GOV_VI } from './governmentText'
import type { DayKey, DayRange } from './governmentTypes'
import { dayText, rangeProblem, type RangeProblem } from './range'

export interface RangePickerProps {
  /** The range on screen (the response's `from`/`to`), or empty before the first answer. */
  readonly initialFrom: DayKey | ''
  readonly initialTo: DayKey | ''
  /** The last day that can be picked: `dataThrough` once known, else yesterday in Vietnam. */
  readonly latest: DayKey
  readonly onApply: (range: DayRange) => void
  /** Back to the backend's default range (no `from`, no `to`). */
  readonly onReset: () => void
}

/**
 * Two dates and "Xem số liệu". Nothing loads while a date is being typed: only the button sends, and only a range the
 * backend accepts (at most 31 days, ending no later than `latest`). It stays usable during a load: a newer range
 * replaces the load in flight. Mount it again (`key`) to show a new answer's range.
 */
export function RangePicker({ initialFrom, initialTo, latest, onApply, onReset }: RangePickerProps) {
  const [from, setFrom] = useState<string>(initialFrom)
  const [to, setTo] = useState<string>(initialTo)
  const [problem, setProblem] = useState<RangeProblem | null>(null)

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const found = rangeProblem(from, to, latest)
    setProblem(found)
    if (found === null) onApply({ from, to })
  }

  const errorId = 'sfgRangeError'
  const hintId = 'sfgRangeHint'
  const describedBy = problem === null ? hintId : `${errorId} ${hintId}`
  return (
    <form className="sfg-range" onSubmit={handleSubmit} noValidate aria-label={GOV_VI.picker.legend}>
      <label className="sf-field sfg-date">
        {GOV_VI.picker.from}
        <input
          type="date" name="from" value={from} max={latest} required
          aria-invalid={problem !== null || undefined} aria-describedby={describedBy}
          onChange={(e) => setFrom(e.target.value)}
        />
      </label>
      <label className="sf-field sfg-date">
        {GOV_VI.picker.to}
        <input
          type="date" name="to" value={to} max={latest} required
          aria-invalid={problem !== null || undefined} aria-describedby={describedBy}
          onChange={(e) => setTo(e.target.value)}
        />
      </label>
      <div className="sfg-range-actions">
        <button type="submit" className="btn">{GOV_VI.picker.submit}</button>
        <button type="button" className="btn soft" onClick={onReset}>{GOV_VI.picker.reset}</button>
      </div>
      <p id={hintId} className="sfg-range-hint">{GOV_VI.picker.hint(dayText(latest))}</p>
      {problem !== null && <p id={errorId} className="sf-error sfg-range-error" role="alert">{GOV_VI.picker.problem[problem]}</p>}
    </form>
  )
}
