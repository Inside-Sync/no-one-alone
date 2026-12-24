'use client'

import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Icon } from '@/components/ui/Icon'
import { shortTime } from '../incident'
import { REASON_MAX_LENGTH } from './hospitalApi'
import {
  actionsFor, ageText, openButtonId, areaText, distanceText, flagsOf, needsAttention, outcomeText, stateText, triggerText, waitedText,
} from './hospitalRules'
import type { PendingAction } from './hospitalStore'
import { HOSPITAL_VI } from './hospitalText'
import type { CaseState, HospitalCaseSummary } from './hospitalTypes'
import { useWallClock } from './useClock'

const titleId = (caseId: string): string => `hsCase-${caseId}`

const STATE_TONE: Readonly<Record<CaseState, string>> = {
  OPEN: 'is-open', ACCEPTED: 'is-act', DISPATCHED: 'is-go', ARRIVED: 'is-there', CLOSED: 'is-done', CANCELLED: 'is-done', WITHDRAWN: 'is-done',
}

/** The case state as a tag with words (never colour alone); an unknown state reads "Trạng thái chưa rõ". */
export function StateTag({ c }: { c: HospitalCaseSummary }) {
  const tone = c.state ? STATE_TONE[c.state] : 'is-unknown'
  return (
    <span className={`hs-state ${tone}`}>
      <span className="ic"><Icon name={c.state === null ? 'circle-help' : c.state === 'OPEN' ? 'siren' : 'ambulance'} /></span>
      {c.state === 'OPEN' ? HOSPITAL_VI.card.request : stateText(c)}
    </span>
  )
}

/** "Đã chờ 2 phút · Báo lúc 21:40" for a waiting case (server clock, moving on every second); "Báo lúc 21:40" otherwise. */
export function Waited({ c, clockOffsetMs }: { c: HospitalCaseSummary; clockOffsetMs: number }) {
  const now = useWallClock()
  // Only a waiting (or unknown) case "waits"; for the others the request time is enough (the timeline has the rest).
  const waited = c.state === 'OPEN' || c.state === null ? waitedText(c, now + clockOffsetMs) : null
  const at = shortTime(c.requestedAt)
  return (
    <span className="hs-waited">
      <span className="ic"><Icon name="clock" /></span>
      {waited && <b>{waited}</b>}
      {!at && HOSPITAL_VI.card.noTime}
      {at && <span className="hs-at">{HOSPITAL_VI.card.requestedAt(at)}</span>}
    </span>
  )
}

/** The flags on a case, loudest first, each with an icon and words. */
export function CaseFlags({ c }: { c: HospitalCaseSummary }) {
  const flags = flagsOf(c)
  if (flags.length === 0) return null
  return (
    <ul className="hs-flags">
      {flags.map((f) => (
        <li key={f.key} className={`hs-flag ${f.tone}`}>
          <span className="ic"><Icon name={f.tone === 'info' ? 'users' : 'triangle-alert'} /></span>
          {HOSPITAL_VI.flags[f.key]}
        </li>
      ))}
    </ul>
  )
}

/** Reason, alert and age band: the only facts about the person before the case is taken. */
export function CaseFacts({ c }: { c: HospitalCaseSummary }) {
  return (
    <dl className="hs-facts">
      <div><dt>{HOSPITAL_VI.card.reason}</dt><dd>{outcomeText(c)}</dd></div>
      <div><dt>{HOSPITAL_VI.card.trigger}</dt><dd>{triggerText(c)}</dd></div>
      <div><dt>{HOSPITAL_VI.card.age}</dt><dd>{ageText(c)}</dd></div>
    </dl>
  )
}

export interface CaseCardProps {
  readonly c: HospitalCaseSummary
  readonly clockOffsetMs: number
  readonly selected: boolean
  readonly pending: PendingAction | null
  /** No connection: what is shown may be old, so no button sends anything. */
  readonly locked: boolean
  readonly onAccept: () => void
  readonly onDecline: (reason: string) => void
  readonly onOpen: () => void
}

/**
 * One case in a list. A waiting case shows only the summary fields (area, distance, reason, age band, flags) with
 * "Nhận ca" and "Từ chối"; a case this hospital holds or has closed opens its detail.
 */
export function CaseCard({ c, clockOffsetMs, selected, pending, locked, onAccept, onDecline, onOpen }: CaseCardProps) {
  const isOpen = c.state === 'OPEN'
  const actions = actionsFor(c.state)
  const busy = pending !== null
  const mineSending = pending?.caseId === c.caseId ? pending.action : null
  const area = areaText(c.areaName)

  return (
    <article
      className={`glass card hs-card${needsAttention(c) ? ' is-attn' : ''}${isOpen ? ' is-waiting' : ''}${selected ? ' is-selected' : ''}`}
      aria-labelledby={titleId(c.caseId)}
      aria-current={selected ? 'true' : undefined}
    >
      <div className="hs-card-top">
        <StateTag c={c} />
        <Waited c={c} clockOffsetMs={clockOffsetMs} />
      </div>
      <div className="hs-where">
        <h3 className="hs-area" id={titleId(c.caseId)}>{area}</h3>
        <p className="hs-dist"><span className="ic"><Icon name="map-pin" /></span>{distanceText(c.approxDistanceKm)}</p>
      </div>
      <CaseFacts c={c} />
      <CaseFlags c={c} />
      {c.state === null && <p className="hs-neutral">{HOSPITAL_VI.card.unknownState}</p>}
      {c.disposition && <p className="hs-neutral"><b>{HOSPITAL_VI.detail.disposition}:</b> {HOSPITAL_VI.disposition[c.disposition]}</p>}
      {isOpen && <p className="hs-privacy"><span className="ic"><Icon name="lock" /></span>{HOSPITAL_VI.card.privacy}</p>}
      {isOpen && actions.includes('accept') ? (
        <WaitingActions
          caseId={c.caseId}
          disabled={busy || locked}
          sending={mineSending}
          onAccept={onAccept}
          onDecline={onDecline}
        />
      ) : (
        <div className="hs-actions">
          <button
            type="button"
            id={openButtonId(c.caseId)}
            className="btn hs-btn"
            aria-label={HOSPITAL_VI.card.openLabel(area)}
            aria-expanded={selected}
            onClick={onOpen}
          >
            <span className="ic"><Icon name="right" /></span>{HOSPITAL_VI.card.open}
          </button>
        </div>
      )}
    </article>
  )
}

interface WaitingActionsProps {
  readonly caseId: string
  readonly disabled: boolean
  readonly sending: PendingAction['action'] | null
  readonly onAccept: () => void
  readonly onDecline: (reason: string) => void
}

/** "Nhận ca" at once; "Từ chối" asks first (with an optional reason), because every refusal brings 115 closer. */
export function WaitingActions({ caseId, disabled, sending, onAccept, onDecline }: WaitingActionsProps) {
  const [confirming, setConfirming] = useState(false)
  const [reason, setReason] = useState('')
  const declineRef = useRef<HTMLButtonElement>(null)
  const formTitle = `hsDecline-${caseId}`

  const handleCancel = () => {
    flushSync(() => setConfirming(false))
    declineRef.current?.focus()
  }

  if (confirming) {
    return (
      <form
        className="hs-form"
        aria-labelledby={formTitle}
        onSubmit={(e) => {
          e.preventDefault()
          if (!disabled) onDecline(reason)
        }}
      >
        <b id={formTitle} className="hs-form-title">{HOSPITAL_VI.actions.declineTitle}</b>
        <p className="hs-form-body">{HOSPITAL_VI.actions.declineBody}</p>
        <label className="sf-field">
          {HOSPITAL_VI.actions.declineReason}
          <input
            // The form opened from a button press: the first field takes focus.
            autoFocus
            value={reason}
            maxLength={REASON_MAX_LENGTH}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') handleCancel() }}
          />
        </label>
        <div className="hs-actions">
          <button type="submit" className="btn sos hs-btn" disabled={disabled}>
            {sending === 'decline' ? HOSPITAL_VI.actions.sending : HOSPITAL_VI.actions.declineConfirm}
          </button>
          <button type="button" className="btn soft hs-btn" onClick={handleCancel}>{HOSPITAL_VI.actions.cancel}</button>
        </div>
      </form>
    )
  }

  return (
    <div className="hs-actions" role="group" aria-label={HOSPITAL_VI.actions.groupLabel}>
      <button type="button" className="btn hs-btn hs-primary" disabled={disabled} onClick={onAccept}>
        <span className="ic"><Icon name="check" /></span>
        {sending === 'accept' ? HOSPITAL_VI.actions.sending : HOSPITAL_VI.actions.accept}
      </button>
      <button ref={declineRef} type="button" className="btn soft hs-btn" disabled={disabled} onClick={() => setConfirming(true)}>
        {HOSPITAL_VI.actions.decline}
      </button>
    </div>
  )
}
