'use client'

import { Icon, type IconName } from '@/components/ui/Icon'
import type { MyResponse, WatchedIncident } from '../types'
import { helperRows, nobodyComing } from './medical'
import { MEDICAL_VI } from './medicalText'

const RESPONSE_ICON: Record<MyResponse, IconName> = {
  ARRIVED: 'map-pin',
  ON_MY_WAY: 'car',
  RESOLVED: 'circle-check',
  NONE: 'clock',
  CANNOT: 'circle-x',
}

/**
 * Who of the Health Circle is there, on the way, cannot come or has not answered. Each answer is a word and an icon,
 * never a colour alone. Nothing shows when the backend sends no list (older backend).
 */
export function HelpersList({ incident }: { incident: WatchedIncident }) {
  if (incident.helpers === null) return null
  const rows = helperRows(incident.helpers)
  const titleId = `fmHelpers-${incident.incidentId}`
  return (
    <section className="fm-helpers" aria-labelledby={titleId}>
      <h3 id={titleId} className="fm-h3"><span className="ic"><Icon name="users" /></span>{MEDICAL_VI.helpers.title}</h3>
      {nobodyComing(incident) && (
        <p className="fm-nobody"><span className="ic"><Icon name="triangle-alert" /></span>{MEDICAL_VI.helpers.nobodyComing}</p>
      )}
      {rows.length > 0 && (
        <ul className="fm-helper-list">
          {rows.map((r) => (
            <li key={r.key} className={`fm-helper is-${r.response === null ? 'unknown' : r.response.toLowerCase()}`}>
              <span className="ic"><Icon name={r.response === null ? 'circle-help' : RESPONSE_ICON[r.response]} /></span>
              <b className="fm-helper-name">{r.name}</b>
              <span className="fm-helper-state">
                {r.label}
                {r.at && <small> {MEDICAL_VI.helpers.at(r.at)}</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
