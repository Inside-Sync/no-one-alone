'use client'

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Icon } from '@/components/ui/Icon'
import { clockText, shortTime } from '../incident'
import { mapPointsOf } from '../map/mapPoints'
import { VietMap } from '../map/VietMap'
import type { CareApiError } from '../shared/http'
import { SHARED_VI } from '../shared/sharedText'
import { usePolling } from '../shared/usePolling'
import { CaseFacts, CaseFlags, StateTag, Waited } from './CaseCard'
import { CloseCaseForm } from './CloseCaseForm'
import { actionsFor, areaText, directionsLink, distanceText, fixMeta, isEnded, isHeld, pinLink, telLink } from './hospitalRules'
import type { ActionInput, PendingAction } from './hospitalStore'
import { HOSPITAL_VI } from './hospitalText'
import type { CaseAction, CaseIdentity, CasePerson, HospitalCaseDetail, HospitalCaseSummary } from './hospitalTypes'
import { useWallClock } from './useClock'
import { WithdrawForm } from './WithdrawForm'

/** The open case is asked again this often (plan W3). */
const DETAIL_POLL_MS = 5_000

const TITLE_ID = 'hsDetailTitle'

export interface CaseDetailProps {
  /** The case as last seen in a list, shown while its detail loads. */
  readonly summary: HospitalCaseSummary | null
  readonly detail: HospitalCaseDetail | null
  readonly gone: boolean
  readonly clockOffsetMs: number
  readonly pending: PendingAction | null
  /** The lists cannot be refreshed: buttons are locked. */
  readonly listsFailing: boolean
  readonly pollDetail: (signal: AbortSignal) => Promise<void>
  readonly onPollError: (error: CareApiError) => void
  readonly onAction: (input: ActionInput) => void
  readonly onBack: () => void
}

/**
 * One case opened: flags first, then who and where (only when `identityVisible === true`), the next steps, and the
 * timeline. Polled every 5 seconds while open. The heading takes focus when it opens.
 */
export function CaseDetail({
  summary, detail, gone, clockOffsetMs, pending, listsFailing, pollDetail, onPollError, onAction, onBack,
}: CaseDetailProps) {
  const poll = usePolling(pollDetail, DETAIL_POLL_MS, { onError: onPollError })
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  const c = detail?.case ?? summary
  const locked = listsFailing || poll.failing
  const backButton = (
    <button type="button" className="btn soft sm hs-back" onClick={onBack}>
      <span className="ic"><Icon name="left" /></span>{HOSPITAL_VI.detail.back}
    </button>
  )

  if (gone || !c) {
    return (
      <section className="glass card hs-detail" aria-labelledby={TITLE_ID}>
        {backButton}
        <h2 id={TITLE_ID} ref={headingRef} tabIndex={-1} className="hs-detail-title">
          {gone ? HOSPITAL_VI.detail.gone : HOSPITAL_VI.detail.loading}
        </h2>
      </section>
    )
  }

  const identity = detail?.identityVisible === true ? detail.identity : null
  const name = identity?.wearer?.displayName || null
  const area = areaText(c.areaName)

  return (
    <section className={`glass card hs-detail${locked ? ' is-stale' : ''}`} aria-labelledby={TITLE_ID}>
      <div className="hs-detail-top">
        {backButton}
        <StateTag c={c} />
        <Waited c={c} clockOffsetMs={clockOffsetMs} />
      </div>
      <h2 id={TITLE_ID} ref={headingRef} tabIndex={-1} className="hs-detail-title">
        {name ?? `${HOSPITAL_VI.card.request} · ${area}`}
      </h2>
      <p className="hs-dist"><span className="ic"><Icon name="map-pin" /></span>{area} · {distanceText(c.approxDistanceKm)}</p>
      {poll.failing && (
        <p className="sf-stale-line" role="alert">
          {poll.lastOkAt !== null ? SHARED_VI.staleSince(clockText(poll.lastOkAt)) : SHARED_VI.staleNever}
        </p>
      )}
      <CaseFlags c={c} />
      {c.cancelledByFamily && detail?.familyCancelReason && (
        <p className="hs-neutral">{HOSPITAL_VI.familyCancelReason[detail.familyCancelReason]}</p>
      )}
      {c.state === null && <p className="hs-neutral">{HOSPITAL_VI.card.unknownState}</p>}

      {identity && <IdentityBlock identity={identity} clockOffsetMs={clockOffsetMs} />}
      {!identity && <IdentityHidden c={c} loading={detail === null} />}

      <DetailActions key={c.state ?? 'unknown'} c={c} pending={pending} locked={locked} onAction={onAction} />
      <Timeline c={c} />
      <CaseFacts c={c} />
      {c.disposition && <p className="hs-neutral"><b>{HOSPITAL_VI.detail.disposition}:</b> {HOSPITAL_VI.disposition[c.disposition]}</p>}
    </section>
  )
}

/** Why no name or address is shown. */
function IdentityHidden({ c, loading }: { c: HospitalCaseSummary; loading: boolean }) {
  if (loading) return <p className="sf-note" role="status"><span className="ic"><Icon name="refresh-cw" /></span>{HOSPITAL_VI.detail.loading}</p>
  const text = isEnded(c.state) ? HOSPITAL_VI.detail.closedNoIdentity : isHeld(c.state) ? HOSPITAL_VI.detail.noIdentity : HOSPITAL_VI.card.privacy
  return <p className="hs-privacy"><span className="ic"><Icon name="lock" /></span>{text}</p>
}

function PhoneLine({ person }: { person: CasePerson }) {
  const href = person.phone ? telLink(person.phone) : null
  if (!person.phone) return <span className="hs-muted">{HOSPITAL_VI.detail.noPhone}</span>
  if (!href) return <span>{person.phone}</span>
  return (
    <a className="btn soft hs-btn hs-tel" href={href}>
      <span className="ic"><Icon name="phone" /></span>{HOSPITAL_VI.detail.call(person.phone)}
    </a>
  )
}

/**
 * Name, phone, address, the street map and links to Google Maps: only ever rendered from a detail with
 * `identityVisible === true`, so before the case is taken and after it is closed there is no map and no tile request.
 */
function IdentityBlock({ identity, clockOffsetMs }: { identity: CaseIdentity; clockOffsetMs: number }) {
  const now = useWallClock()
  const { wearer, place, helpersOnScene } = identity
  const last = place?.lastLocation ?? null
  const lastMeta = last ? fixMeta(last, now + clockOffsetMs) : null
  return (
    <div className="hs-identity">
      <section className="hs-block" aria-labelledby="hsPerson">
        <h3 id="hsPerson"><span className="ic"><Icon name="user-round" /></span>{HOSPITAL_VI.detail.person}</h3>
        {/* The name is the heading of the case; here only when there is none. */}
        {!wearer?.displayName && <p className="hs-person">{HOSPITAL_VI.detail.noName}</p>}
        {wearer ? <PhoneLine person={wearer} /> : <span className="hs-muted">{HOSPITAL_VI.detail.noPhone}</span>}
      </section>
      <section className="hs-block" aria-labelledby="hsPlace">
        <h3 id="hsPlace"><span className="ic"><Icon name="map-pin" /></span>{HOSPITAL_VI.detail.place}</h3>
        <p className="hs-address">{place?.addressLine ?? HOSPITAL_VI.detail.noAddress}</p>
        {place?.areaName && <p className="hs-muted">{HOSPITAL_VI.card.area}: {place.areaName}</p>}
        <VietMap points={mapPointsOf(place?.home ?? null, last)} ariaLabel={HOSPITAL_VI.detail.mapLabel} />
        <div className="hs-links">
          {place?.home && (
            <a className="sf-maplink" href={directionsLink(place.home)} target="_blank" rel="noopener noreferrer">
              <span className="ic"><Icon name="map-pin" /></span>{HOSPITAL_VI.detail.openMapsHome}
              <span className="sf-sr"> {HOSPITAL_VI.detail.newTab}</span>
            </a>
          )}
          {last && (
            <span className="hs-fix">
              <a className="sf-maplink" href={pinLink(last)} target="_blank" rel="noopener noreferrer">
                <span className="ic"><Icon name="smartphone" /></span>{HOSPITAL_VI.detail.openMapsLast}
                <span className="sf-sr"> {HOSPITAL_VI.detail.newTab}</span>
              </a>
              {lastMeta && <small className="hs-muted">{lastMeta}</small>}
            </span>
          )}
        </div>
      </section>
      <section className="hs-block" aria-labelledby="hsHelpers">
        <h3 id="hsHelpers"><span className="ic"><Icon name="users" /></span>{HOSPITAL_VI.detail.helpers}</h3>
        {helpersOnScene.length === 0 && <p className="hs-muted">{HOSPITAL_VI.detail.noHelpers}</p>}
        {helpersOnScene.length > 0 && (
          <ul className="hs-people">
            {helpersOnScene.map((h, i) => (
              <li key={`${h.displayName}-${h.phone ?? i}`}>
                <b>{h.displayName || HOSPITAL_VI.detail.noName}</b>
                <PhoneLine person={h} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

const BUTTON_TEXT: Readonly<Record<CaseAction, string>> = {
  accept: HOSPITAL_VI.actions.accept,
  decline: HOSPITAL_VI.actions.decline,
  dispatch: HOSPITAL_VI.actions.dispatch,
  arrived: HOSPITAL_VI.actions.arrived,
  withdraw: HOSPITAL_VI.actions.withdraw,
  close: HOSPITAL_VI.actions.close,
}

type FormKind = 'withdraw' | 'close'

/**
 * The next steps for the case's state, one press each; "Rút khỏi ca" and "Đóng ca" open a form. Keyed by state, so a
 * form closes by itself when the state moves on. Focus goes into a form when it opens and back to its button after.
 */
export function DetailActions({ c, pending, locked, onAction }: {
  c: HospitalCaseSummary
  pending: PendingAction | null
  locked: boolean
  onAction: (input: ActionInput) => void
}) {
  const [form, setForm] = useState<FormKind | null>(null)
  const withdrawRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const actions = actionsFor(c.state)
  if (actions.length === 0) return null

  const disabled = pending !== null || locked
  const sending = pending?.caseId === c.caseId ? pending.action : null

  const handleCancel = (kind: FormKind) => {
    flushSync(() => setForm(null))
    ;(kind === 'withdraw' ? withdrawRef : closeRef).current?.focus()
  }

  const handlePress = (action: CaseAction) => {
    if (action === 'withdraw' || action === 'close') { setForm(action); return }
    if (action === 'accept' || action === 'dispatch' || action === 'arrived') onAction({ action })
  }

  if (form === 'withdraw') {
    return (
      <WithdrawForm
        disabled={disabled}
        sending={sending === 'withdraw'}
        onSubmit={(reason) => onAction({ action: 'withdraw', reason })}
        onCancel={() => handleCancel('withdraw')}
      />
    )
  }
  if (form === 'close') {
    return (
      <CloseCaseForm
        disabled={disabled}
        sending={sending === 'close'}
        onSubmit={(disposition) => onAction({ action: 'close', disposition })}
        onCancel={() => handleCancel('close')}
      />
    )
  }

  // Decline is offered from the list card, which asks first; the detail of a waiting case only offers taking it.
  const shown = actions.filter((a) => a !== 'decline')
  return (
    <div className="hs-actions hs-detail-actions" role="group" aria-label={HOSPITAL_VI.actions.groupLabel}>
      {shown.map((a) => {
        const quiet = a === 'withdraw'
        return (
          <button
            key={a}
            ref={a === 'withdraw' ? withdrawRef : a === 'close' ? closeRef : undefined}
            type="button"
            className={`btn hs-btn${quiet ? ' soft' : ' hs-primary'}`}
            disabled={disabled}
            onClick={() => handlePress(a)}
          >
            {sending === a ? HOSPITAL_VI.actions.sending : BUTTON_TEXT[a]}
          </button>
        )
      })}
    </div>
  )
}

/** Requested, taken, sent, there, closed: server times only; a step not reached reads "chưa". */
function Timeline({ c }: { c: HospitalCaseSummary }) {
  const steps = [
    { id: 'requested', label: HOSPITAL_VI.detail.requested, at: c.requestedAt },
    { id: 'accepted', label: HOSPITAL_VI.detail.accepted, at: c.acceptedAt },
    { id: 'dispatched', label: HOSPITAL_VI.detail.dispatched, at: c.dispatchedAt },
    { id: 'arrived', label: HOSPITAL_VI.detail.arrivedAt, at: c.arrivedAt },
    { id: 'closed', label: HOSPITAL_VI.detail.closedAt, at: c.closedAt },
  ] as const
  return (
    <section className="hs-block" aria-labelledby="hsTimeline">
      <h3 id="hsTimeline"><span className="ic"><Icon name="clock" /></span>{HOSPITAL_VI.detail.timeline}</h3>
      <ol className="hs-timeline">
        {steps.map((s) => {
          const at = shortTime(s.at)
          return (
            <li key={s.id} className={at ? 'done' : 'wait'}>
              <span className="ic"><Icon name={at ? 'circle-check' : 'clock'} /></span>
              <span>{s.label}</span>
              <b>{at ?? HOSPITAL_VI.detail.notYet}</b>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
