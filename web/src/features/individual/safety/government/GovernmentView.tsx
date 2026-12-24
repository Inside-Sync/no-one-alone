'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { wallNow } from '@/lib/clock'
import type { RoleViewProps } from '../roles/RoleGate'
import { isCareApiError, type CareApiErrorKind } from '../shared/http'
import { SHARED_VI } from '../shared/sharedText'
import { AreaTable } from './AreaTable'
import { fetchGovernmentSummary } from './governmentApi'
import { GOV_VI } from './governmentText'
import {
  DEFAULT_MIN_ENROLLED_PER_AREA, DEFAULT_SUPPRESSED_BELOW, type DayRange, type GovernmentSummary,
} from './governmentTypes'
import { dayText, vietnamYesterday } from './range'
import { RangePicker } from './RangePicker'
import './government.css'

/** One load. A new object per load (a new range, "Thử lại"), so an answer can be matched to the load that asked. */
interface Query {
  /** Null: the backend's default range (no `from`, no `to`). */
  readonly range: DayRange | null
}

type LoadError = 'network' | 'server' | 'badResponse' | 'badRequest'

type Outcome =
  | { readonly query: Query; readonly ok: true; readonly summary: GovernmentSummary }
  | { readonly query: Query; readonly ok: false; readonly error: LoadError }

/** The last answer that loaded, and a count that changes with every one (so the picker shows its range again). */
interface Loaded {
  readonly summary: GovernmentSummary
  readonly seq: number
}

const loadErrorOf = (kind: CareApiErrorKind): LoadError => {
  if (kind === 'network' || kind === 'badResponse' || kind === 'badRequest') return kind
  return 'server'
}

const errorText = (error: LoadError): string => (error === 'badRequest' ? GOV_VI.badRange : SHARED_VI.errors[error])

/**
 * The government view of the Safety calls tab: area figures for a range of days (plan section 4.4, task W4).
 * - Loads once on open (the backend's default range) and again only when the range changes or on "Thử lại"; no timer.
 * - Only the latest load can fill the screen: the one before is aborted and its late answer ignored.
 * - 401 (or 403 without a known code) ends the session; 403 NOT_ORGANIZATION_MEMBER shows NoRoleCard.
 * - A response that does not fit is an error, never zeros. Figures and totals are shown as sent (cells.ts).
 */
export function GovernmentView({ api, token, organization, onSignOut, onForbidden }: RoleViewProps) {
  const [query, setQuery] = useState<Query>(() => ({ range: null }))
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  // Before the first answer, the latest day allowed is yesterday in Vietnam (not in the browser's zone).
  const [yesterday] = useState(() => vietnamYesterday(wallNow()))

  const handleAccessLost = useEffectEvent((kind: 'unauthorized' | 'forbidden') => {
    if (kind === 'unauthorized') onSignOut(true)
    else onForbidden()
  })

  useEffect(() => {
    const ctrl = new AbortController()
    fetchGovernmentSummary(api, token, query.range, ctrl.signal).then(
      (summary) => {
        if (ctrl.signal.aborted) return
        setOutcome({ query, ok: true, summary })
        setLoaded((prev) => ({ summary, seq: (prev?.seq ?? 0) + 1 }))
      },
      (e: unknown) => {
        if (ctrl.signal.aborted) return
        // Anything that is not a CareApiError came from reading the answer: shown as unreadable, not swallowed.
        const kind: CareApiErrorKind = isCareApiError(e) ? e.kind : 'badResponse'
        if (kind === 'aborted') return
        if (kind === 'unauthorized' || kind === 'forbidden') {
          handleAccessLost(kind)
          return
        }
        setOutcome({ query, ok: false, error: loadErrorOf(kind) })
      },
    )
    return () => ctrl.abort()
  }, [api, token, query])

  const loading = outcome?.query !== query
  const current = outcome !== null && !loading && outcome.ok ? outcome.summary : null
  const error = outcome !== null && !loading && !outcome.ok ? outcome.error : null
  const known = loaded?.summary ?? null
  const latest = known?.dataThrough ?? yesterday
  const suppressedBelow = known?.suppressedBelow ?? DEFAULT_SUPPRESSED_BELOW

  const handleApply = (range: DayRange) => setQuery({ range })
  const handleReset = () => setQuery({ range: null })
  const handleRetry = () => setQuery({ range: query.range })

  let status = ''
  if (loading) status = query.range ? GOV_VI.loadingRange(dayText(query.range.from), dayText(query.range.to)) : GOV_VI.loading
  else if (current) status = GOV_VI.loaded(dayText(current.from), dayText(current.to))

  return (
    <>
      <section className="glass sf-bar c12 sfg-bar" aria-label={organization.name}>
        <span className="sf-bar-state">
          <span className="ic"><Icon name="chart-column" /></span>
          <b>{organization.name}</b>
        </span>
        <button type="button" className="btn soft sm sf-out" onClick={() => onSignOut(false)}>{SHARED_VI.signOut}</button>
      </section>

      {current?.synthetic && (
        <p className="c12 sfg-synthetic" role="note">
          <span className="ic"><Icon name="flask-conical" /></span>
          <span><b>{GOV_VI.synthetic.title}</b> {GOV_VI.synthetic.body}</span>
        </p>
      )}

      <article className="glass card c12 sfg-head" aria-labelledby="sfgTitle" aria-busy={loading}>
        <div className="ch">
          <span className="li"><span className="ic"><Icon name="chart-column" /></span></span>
          <h2 id="sfgTitle">{GOV_VI.title}</h2>
          {current && <span className="meta sfg-shown">{GOV_VI.rangeShown(dayText(current.from), dayText(current.to))}</span>}
        </div>
        <p className="sfg-note">
          {GOV_VI.note(
            known ? dayText(known.dataThrough) : null,
            suppressedBelow,
            known?.minEnrolledPerArea ?? DEFAULT_MIN_ENROLLED_PER_AREA,
          )}
        </p>
        <Legend suppressedBelow={suppressedBelow} />
        <RangePicker
          key={loaded?.seq ?? 0}
          initialFrom={known?.from ?? ''}
          initialTo={known?.to ?? ''}
          latest={latest}
          onApply={handleApply}
          onReset={handleReset}
        />
        <p className="sf-note sfg-status" role="status" aria-live="polite" aria-atomic="true">
          {loading && <span className="ic"><Icon name="refresh-cw" /></span>}
          {status}
        </p>
      </article>

      {error !== null && (
        <article className="glass card c12 sf-gate sfg-failed" aria-labelledby="sfgFailedTitle">
          <h2 id="sfgFailedTitle">{GOV_VI.loadFailedTitle}</h2>
          <p className="sf-error" role="alert">
            <span className="ic"><Icon name="triangle-alert" /></span>{errorText(error)}
          </p>
          <div className="sf-gate-actions">
            <button type="button" className="btn" onClick={handleRetry}>{SHARED_VI.retry}</button>
          </div>
        </article>
      )}

      {current && current.areas.length === 0 && (
        <article className="glass card c12 idle sfg-noareas" aria-labelledby="sfgNoAreas">
          <span className="li sf-empty-ic"><span className="ic"><Icon name="map-pin" /></span></span>
          <h2 id="sfgNoAreas">{GOV_VI.noAreas.title}</h2>
          <p>{GOV_VI.noAreas.body}</p>
        </article>
      )}

      {current?.areas.map((area) => (
        <AreaTable
          key={area.areaId}
          area={area}
          from={current.from}
          to={current.to}
          minEnrolledPerArea={current.minEnrolledPerArea}
        />
      ))}
    </>
  )
}

/** What "< 5", "—" and "ít nhất N" mean, once for every table. */
function Legend({ suppressedBelow }: { suppressedBelow: number }) {
  return (
    <dl className="sfg-legend" aria-label={GOV_VI.legend.label}>
      <div>
        <dt><span className="sfg-mark is-suppressed">{GOV_VI.cell.suppressed}</span></dt>
        <dd>{GOV_VI.legend.suppressed(suppressedBelow)}</dd>
      </div>
      <div>
        <dt><span className="sfg-mark is-notComputed">{GOV_VI.cell.notComputed}</span></dt>
        <dd>{GOV_VI.legend.notComputed}</dd>
      </div>
      <div>
        <dt><span className="sfg-mark is-atLeast">{GOV_VI.cell.atLeast('N')}</span></dt>
        <dd>{GOV_VI.legend.atLeast}</dd>
      </div>
    </dl>
  )
}
