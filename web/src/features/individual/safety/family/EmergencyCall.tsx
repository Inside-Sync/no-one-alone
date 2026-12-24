'use client'

import { Icon } from '@/components/ui/Icon'
import { EMERGENCY_TEL, shortTime } from '../incident'
import { VI } from '../text'
import type { WatchedIncident } from '../types'
import { prompt115Text } from './medical'
import { MEDICAL_VI } from './medicalText'
import './family.css'

/**
 * "Gọi 115", on every open card in every state. When the backend asks for 115, a red strip with the reason sits right
 * above the button. A click opens `tel:115` itself (a plain link, so it works offline and nothing can hold it up) and
 * tells `onCall` to record the press on InsideSync without waiting.
 */
export function EmergencyCall({ incident, name, notRecorded, onCall }: {
  incident: WatchedIncident
  name: string
  notRecorded: boolean
  onCall: () => void
}) {
  const medical = incident.medical
  const prompt = medical ? prompt115Text(medical, name) : null
  const calledAt = shortTime(medical?.emergencyCalledAt ?? null)
  const hintId = `sfCallHint-${incident.incidentId}`
  const stripId = `fm115-${incident.incidentId}`
  return (
    <div className={`fm-115${prompt ? ' is-prompt' : ''}`}>
      {prompt && (
        <p className="fm-115-strip" id={stripId}>
          <span className="ic"><Icon name="siren" /></span>{prompt}
        </p>
      )}
      <a
        className="btn sos sf-call fm-115-btn"
        href={EMERGENCY_TEL}
        aria-describedby={prompt ? `${stripId} ${hintId}` : hintId}
        onClick={onCall}
      >
        <span className="ic"><Icon name="phone" /></span>{VI.answer.call}
        <span className="sf-call-hint" id={hintId}>{VI.answer.callHint}</span>
      </a>
      {calledAt && <p className="fm-115-note">{MEDICAL_VI.emergency.called(calledAt)}</p>}
      {notRecorded && <p className="fm-115-note">{MEDICAL_VI.emergency.notRecorded}</p>}
    </div>
  )
}
