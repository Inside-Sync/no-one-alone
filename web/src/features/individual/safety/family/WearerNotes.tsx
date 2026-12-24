'use client'

import { Icon } from '@/components/ui/Icon'
import { shortTime } from '../incident'
import type { WatchedIncident } from '../types'
import { MEDICAL_VI } from './medicalText'
import { telLink } from './phone'

/** "{tên} vừa báo là đã ổn" (the alert stays open), and a link to call the wearer when the backend sends a number. */
export function WearerNotes({ incident, name }: { incident: WatchedIncident; name: string }) {
  const okAt = incident.wearerSaysOkAt ? shortTime(incident.wearerSaysOkAt) ?? MEDICAL_VI.hospital.unknownTime : null
  const tel = telLink(incident.wearerPhone)
  if (okAt === null && tel === null) return null
  return (
    <div className="fm-wearer">
      {okAt !== null && (
        <p className="fm-wearer-ok"><span className="ic"><Icon name="info" /></span>{MEDICAL_VI.wearer.saysOk(name, okAt)}</p>
      )}
      {tel && incident.wearerPhone && (
        <a className="btn soft fm-wearer-call" href={tel}>
          <span className="ic"><Icon name="phone" /></span>{MEDICAL_VI.wearer.call(name)}
          <span className="fm-num">{incident.wearerPhone}</span>
        </a>
      )}
    </div>
  )
}
