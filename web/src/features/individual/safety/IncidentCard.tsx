'use client'

import type { ReactNode } from 'react'
import { Icon } from '@/components/ui/Icon'
import { Pill, type PillTone } from '@/components/ui/Pill'
import type { AnswerOptions } from './api'
import { AnswerBar } from './AnswerBar'
import { EmergencyCall } from './family/EmergencyCall'
import { HelpersList } from './family/HelpersList'
import { HospitalPanel } from './family/HospitalPanel'
import { closeReasonText, needs115 } from './family/medical'
import { MEDICAL_VI } from './family/medicalText'
import { WearerNotes } from './family/WearerNotes'
import { clockText, displayName, elapsedText, isObserver, myAnswer, needsSomeone, reasonText, shortTime, startedAt, stepsOf, type Step } from './incident'
import { PlaceBlock } from './PlaceBlock'
import { statusText, VI } from './text'
import type { HelperAnswer, HospitalCancelReason, IncidentStatus, WatchedIncident } from './types'
import type { AnswerState, ClosedCard, MedicalActionState } from './watchStore'

/** What a helper can do on an open card (all bound to this incident). */
export interface IncidentActions {
  readonly answer: (a: HelperAnswer, options?: AnswerOptions) => void
  readonly requestHospital: () => void
  readonly cancelHospital: (reason: HospitalCancelReason) => void
  /** Records a "Gọi 115" press; the link itself opens the call. */
  readonly emergencyCalled: () => void
}

/** An observer's "Gọi 115" press still opens the call, but the backend records only helpers' presses. */
const ignoreCall = () => {}

const toneOf = (s: IncidentStatus | null): PillTone => (s === 'ALERTED' ? 'bad' : s === 'ACKNOWLEDGED' ? 'warn' : s === 'ON_SCENE' ? 'good' : 'plain')

/** "Báo lúc 21:40 · 5 phút trước", from the alert time, else the detection time. */
function WhenLine({ incident, now }: { incident: WatchedIncident; now: number }) {
  const at = startedAt(incident)
  const alerted = shortTime(incident.alertedAt)
  const detected = shortTime(incident.detectedAt)
  const label = alerted ? VI.incident.alertedAt(alerted) : detected ? VI.incident.detectedAt(detected) : VI.incident.noTime
  return (
    <span className="sf-when">
      <span className="ic"><Icon name="clock" /></span>
      {label}
      {at !== null && <> · <b>{elapsedText(at, now)}</b></>}
    </span>
  )
}

/** Heart-rate alert -> AI call -> Health Circle alerted -> someone on the way: a done step has a tick, a waiting one a clock. */
function Steps({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className="sf-steps" aria-label={VI.steps.label}>
      {steps.map((s) => (
        <li key={s.id} className={s.done ? 'done' : 'wait'}>
          <span className="ic"><Icon name={s.done ? 'circle-check' : 'clock'} /></span>
          <span className="sf-step-t">
            <b>{s.label}</b>
            {(s.detail || s.at) && <small>{[s.detail, s.at].filter(Boolean).join(' · ')}</small>}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Who, why and since when: the top of every card. */
function Head({ incident, name, now, tag }: { incident: WatchedIncident; name: string; now: number; tag: ReactNode }) {
  const headId = `sfName-${incident.incidentId}`
  return (
    <>
      <div className="sf-head">
        {tag}
        <WhenLine incident={incident} now={now} />
      </div>
      <h2 className="sf-name" id={headId}>{name}</h2>
      <p className="sf-reason"><span className="ic"><Icon name="heart-pulse" /></span>{reasonText(incident)}</p>
    </>
  )
}

/**
 * One open alert, most urgent first: who, why and when; the red 115 strip and button when the backend asks for 115;
 * the wearer's own "I am fine"; who else is coming; the helper's answers; the hospital; 115 (always there); the steps
 * and the place. Unanswered alerts and 115 prompts stand out.
 */
export function IncidentCard({ incident, now, stale, answerState, medicalAction, emergencyNotRecorded, actions }: {
  incident: WatchedIncident
  now: number
  stale: boolean
  answerState: AnswerState | undefined
  medicalAction: MedicalActionState | undefined
  emergencyNotRecorded: boolean
  actions: IncidentActions
}) {
  const name = displayName(incident)
  const prompt = needs115(incident)
  const urgent = needsSomeone(incident) || prompt
  const mine = myAnswer(incident)
  const observer = isObserver(incident)
  const call = <EmergencyCall incident={incident} name={name} notRecorded={emergencyNotRecorded} onCall={observer ? ignoreCall : actions.emergencyCalled} />
  const tag = urgent
    ? <span className="sf-tag"><span className="ic"><Icon name="triangle-alert" /></span>{VI.incident.alertTag}</span>
    : null
  return (
    <article
      className={`glass card c12 sf-card${urgent ? ' is-urgent' : ''}${stale ? ' is-stale' : ''}`}
      aria-labelledby={`sfName-${incident.incidentId}`}
    >
      <div className="sf-body">
        <div className="sf-main">
          <Head incident={incident} name={name} now={now} tag={<>{tag}<Pill tone={toneOf(incident.status)}>{statusText(incident.status)}</Pill></>} />
          {prompt && call}
          <WearerNotes incident={incident} name={name} />
          <HelpersList incident={incident} />
          {mine && <p className="sf-mine"><span className="ic"><Icon name="check" /></span>{VI.answer.mine[mine]}</p>}
          {!observer && <AnswerBar incident={incident} name={name} answerState={answerState} onAnswer={actions.answer} />}
          {!prompt && call}
          <HospitalPanel
            incident={incident}
            name={name}
            action={medicalAction}
            onRequest={actions.requestHospital}
            onCancel={actions.cancelHospital}
          />
          <Steps steps={stepsOf(incident)} />
        </div>
        <PlaceBlock incident={incident} name={name} now={now} />
      </div>
    </article>
  )
}

/** Why it closed, true to the server's reason; without one (older backend), only when. */
function closedLine(card: ClosedCard, at: string): string {
  if (card.byMe) return card.cancelledHospital ? `${VI.closed.byMe(at)} ${MEDICAL_VI.closed.hospitalCancelled}` : VI.closed.byMe(at)
  return closeReasonText(card.incident, at) ?? VI.closed.closedAt(at)
}

/** A closed alert: closed look, when it closed and why (the server's reason; none when it sent none). */
export function ClosedIncidentCard({ card, now, onDismiss }: { card: ClosedCard; now: number; onDismiss: () => void }) {
  const { incident } = card
  const name = displayName(incident)
  const at = clockText(card.closedAt)
  return (
    <article className="glass card c12 sf-card is-closed" aria-labelledby={`sfName-${incident.incidentId}`}>
      <Head
        incident={incident}
        name={name}
        now={now}
        tag={<span className="sf-tag closed"><span className="ic"><Icon name="circle-check" /></span>{VI.closed.tag}</span>}
      />
      <Steps steps={stepsOf(incident, card.byMe)} />
      <div className="sf-closed-line">
        <p>{closedLine(card, at)}</p>
        <button type="button" className="btn soft sm" aria-label={VI.closed.dismissLabel(name)} onClick={onDismiss}>
          <span className="ic"><Icon name="x" /></span>{VI.closed.dismiss}
        </button>
      </div>
    </article>
  )
}
