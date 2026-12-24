'use client'

import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Icon } from '@/components/ui/Icon'
import type { HospitalCancelReason, WatchedIncident } from '../types'
import { HOSPITAL_CANCEL_REASONS } from '../types'
import type { MedicalActionState } from '../watchStore'
import { ConfirmBox } from './ConfirmBox'
import { actionErrorText, cannotRequestText, hospitalHold, hospitalName, lineInStrip, medicalLine, milestones } from './medical'
import { MEDICAL_VI } from './medicalText'
import { telLink } from './phone'

const V = MEDICAL_VI.hospital

type Confirming = 'request' | 'cancel' | null

/**
 * The hospital block of an open alert: where the request stands (with the hospital's name, times and phone), why it
 * cannot be sent when it cannot, "Báo bệnh viện" and "Huỷ yêu cầu bệnh viện" each behind a confirmation step, and the
 * result of the last action. Nothing shows when the backend sends no hospital block (older backend).
 */
export function HospitalPanel({ incident, name, action, onRequest, onCancel }: {
  incident: WatchedIncident
  name: string
  action: MedicalActionState | undefined
  onRequest: () => void
  onCancel: (reason: HospitalCancelReason) => void
}) {
  const [confirming, setConfirming] = useState<Confirming>(null)
  const requestRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const medical = incident.medical
  if (medical === null) return null

  const line = lineInStrip(medical) ? null : medicalLine(medical, name)
  const why = cannotRequestText(medical, name)
  const times = milestones(medical)
  const hospitalTel = telLink(medical.hospital?.phone ?? null)
  const sending = action?.sending
  const titleId = `fmHosp-${incident.incidentId}`

  /** Closes the confirmation without acting; focus goes back to the button that opened it. */
  const handleStepBack = () => {
    const opener = confirming === 'request' ? requestRef : cancelRef
    flushSync(() => setConfirming(null))
    opener.current?.focus()
  }

  return (
    <section className="fm-hosp" aria-labelledby={titleId}>
      <div className="fm-hosp-head">
        <h3 id={titleId} className="fm-h3"><span className="ic"><Icon name="hospital" /></span>{V.title}</h3>
        {incident.areaName && <span className="fm-area">{V.area(incident.areaName)}</span>}
      </div>
      {line && <p className={`fm-hosp-line is-${line.tone}`}>{line.text}</p>}
      {times.length > 0 && (
        <ol className="fm-times" aria-label={V.milestones}>
          {times.map((t) => <li key={t.id}><span>{t.label}</span> <b>{t.at}</b></li>)}
        </ol>
      )}
      {hospitalTel && medical.hospital?.phone && (
        <a className="btn soft fm-hosp-call" href={hospitalTel}>
          <span className="ic"><Icon name="phone" /></span>{V.callHospital(hospitalName(medical))}
          <span className="fm-num">{medical.hospital.phone}</span>
        </a>
      )}
      {why && <p className="fm-hosp-why"><span className="ic"><Icon name="info" /></span>{why}</p>}

      {action?.unconfirmed && <p className="fm-action is-unsure" role="status">{MEDICAL_VI.action.unconfirmed}</p>}
      {action?.rechecked && <p className="fm-action" role="status">{MEDICAL_VI.action.rechecked}</p>}
      {action?.error && <p className="sf-error" role="alert"><span className="ic"><Icon name="triangle-alert" /></span>{actionErrorText(action.error, name)}</p>}

      {medical.canRequestHospital && confirming === 'request' && (
        <ConfirmBox
          tone="plain"
          title={V.confirmTitle}
          body={V.confirmBody(name)}
          actions={[{ key: 'yes', label: V.confirmYes, onSelect: () => { setConfirming(null); onRequest() } }]}
          cancelLabel={V.confirmNo}
          onCancel={handleStepBack}
        />
      )}
      {medical.canCancel && confirming === 'cancel' && (
        <ConfirmBox
          tone="danger"
          title={V.cancelTitle}
          body={hospitalHold(medical) === 'held' ? V.cancelBodyHeld(hospitalName(medical)) : V.cancelBodyWaiting}
          actions={HOSPITAL_CANCEL_REASONS.map((r) => ({
            key: r,
            label: V.cancelYes(V.cancelReason[r]),
            onSelect: () => { setConfirming(null); onCancel(r) },
          }))}
          cancelLabel={V.cancelNo}
          onCancel={handleStepBack}
        />
      )}
      {confirming === null && (medical.canRequestHospital || medical.canCancel) && (
        <div className="fm-hosp-actions">
          {medical.canRequestHospital && (
            <button
              ref={requestRef}
              type="button"
              className="btn fm-hosp-btn"
              disabled={sending !== undefined}
              aria-busy={sending === 'request'}
              onClick={() => setConfirming('request')}
            >
              <span className="ic"><Icon name="hospital" /></span>{sending === 'request' ? V.sending : V.request}
            </button>
          )}
          {medical.canCancel && (
            <button
              ref={cancelRef}
              type="button"
              className="btn soft fm-hosp-btn"
              disabled={sending !== undefined}
              aria-busy={sending === 'cancel'}
              onClick={() => setConfirming('cancel')}
            >
              <span className="ic"><Icon name="x" /></span>{sending === 'cancel' ? V.sending : V.cancel}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
