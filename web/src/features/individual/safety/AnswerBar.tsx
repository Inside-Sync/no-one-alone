'use client'

import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Icon, type IconName } from '@/components/ui/Icon'
import type { AnswerOptions } from './api'
import { ConfirmBox } from './family/ConfirmBox'
import { hospitalHold, hospitalName } from './family/medical'
import { MEDICAL_VI } from './family/medicalText'
import { answersFor } from './incident'
import { VI } from './text'
import type { HelperAnswer, WatchedIncident } from './types'
import type { AnswerState } from './watchStore'

const ANSWER_ICON: Record<HelperAnswer, IconName> = {
  ON_MY_WAY: 'car',
  ARRIVED: 'map-pin',
  CANNOT: 'circle-x',
  RESOLVED: 'circle-check',
}

/** The text of the "close and cancel the hospital" step, by how sure it is that a hospital holds the case. */
function heldBody(incident: WatchedIncident): string {
  const hold = hospitalHold(incident.medical)
  if (hold === 'held' && incident.medical) return MEDICAL_VI.resolve.heldBody(hospitalName(incident.medical))
  if (hold === 'waiting') return MEDICAL_VI.resolve.waitingBody
  return MEDICAL_VI.resolve.unknownBody
}

/**
 * The helper's answers for an incident, and the confirmation that "Đã kiểm tra, mọi việc ổn" closes the alert for
 * everybody. While a hospital holds the case (or may hold it), that step says closing cancels the hospital's car and
 * sends `cancelHospital`. Every button is off while an answer is being sent; a failure says so and can be retried; an
 * answer with no reply in time is "not confirmed", never "failed". The "Gọi 115" link is in `EmergencyCall`.
 */
export function AnswerBar({ incident, name, answerState, onAnswer }: {
  incident: WatchedIncident
  name: string
  answerState: AnswerState | undefined
  onAnswer: (a: HelperAnswer, options?: AnswerOptions) => void
}) {
  const [confirming, setConfirming] = useState(false)
  const resolveRef = useRef<HTMLButtonElement>(null)
  const sending = answerState?.sending
  const failed = answerState?.failed
  const answers = answersFor(incident)
  const titleId = `sfConfirm-${incident.incidentId}`
  const held = hospitalHold(incident.medical) !== 'none'
  const resolveHidden = !incident.canResolve && incident.status !== 'CLOSED' && incident.myResponse !== 'RESOLVED'

  const handleChoose = (a: HelperAnswer) => {
    if (a === 'RESOLVED') { setConfirming(true); return }
    onAnswer(a)
  }
  const handleConfirm = () => {
    setConfirming(false)
    onAnswer('RESOLVED', held ? { cancelHospital: true } : undefined)
  }
  /** Closes the confirmation without acting; focus goes back to "Đã kiểm tra, mọi việc ổn". */
  const handleStepBack = () => {
    flushSync(() => setConfirming(false))
    resolveRef.current?.focus()
  }

  return (
    <div className="sf-answers">
      {confirming && held && (
        <ConfirmBox
          tone="danger"
          title={MEDICAL_VI.resolve.heldTitle}
          body={heldBody(incident)}
          actions={[{ key: 'yes', label: MEDICAL_VI.resolve.yes, onSelect: handleConfirm }]}
          cancelLabel={MEDICAL_VI.resolve.no}
          onCancel={handleStepBack}
        />
      )}
      {confirming && !held && (
        <div className="sf-confirm" role="group" aria-labelledby={titleId} onKeyDown={(e) => { if (e.key === 'Escape') handleStepBack() }}>
          <b id={titleId}>{VI.answer.confirmTitle}</b>
          <p>{VI.answer.confirmBody(name)}</p>
          <div className="row">
            <button type="button" className="btn" autoFocus onClick={handleConfirm}>
              <span className="ic"><Icon name="circle-check" /></span>{VI.answer.confirmYes}
            </button>
            <button type="button" className="btn soft" onClick={handleStepBack}>{VI.answer.confirmNo}</button>
          </div>
        </div>
      )}
      {!confirming && answers.length > 0 && (
        <div className="sf-buttons" role="group" aria-label={VI.answer.groupLabel}>
          {answers.map((a) => (
            <button
              key={a}
              ref={a === 'RESOLVED' ? resolveRef : undefined}
              type="button"
              className={a === 'ON_MY_WAY' || (a === 'ARRIVED' && incident.myResponse === 'ON_MY_WAY') ? 'btn' : 'btn soft'}
              disabled={sending !== undefined}
              aria-busy={sending === a}
              onClick={() => handleChoose(a)}
            >
              <span className="ic"><Icon name={ANSWER_ICON[a]} /></span>
              {sending === a ? VI.answer.sending : VI.answer.label[a]}
            </button>
          ))}
        </div>
      )}
      {resolveHidden && <p className="sf-note"><span className="ic"><Icon name="info" /></span>{MEDICAL_VI.resolve.notAllowed}</p>}
      {failed && !sending && (
        <p className="sf-error" role="alert">
          <span className="ic"><Icon name="triangle-alert" /></span>{VI.answer.failed}
          <button type="button" className="btn soft sm" onClick={() => handleChoose(failed)}>{VI.answer.retry}</button>
        </p>
      )}
      {answerState?.unconfirmed && !sending && (
        <p className="fm-action is-unsure" role="status">{MEDICAL_VI.action.answerUnconfirmed}</p>
      )}
      {answerState?.stillOpen && <p className="sf-note"><span className="ic"><Icon name="info" /></span>{VI.answer.stillOpen}</p>}
    </div>
  )
}
