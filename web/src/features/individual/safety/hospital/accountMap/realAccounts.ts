/**
 * Real people on the hospital map: everyone with an incident in the backend's watch list, which for an IS ADMIN
 * account on dev is everyone's newest incidents (`SAFETY_CALL_ADMIN_DEMO_VIEW`), and for anyone else only the people
 * they already help. A person with no incident is not in it, so the map does not show them yet.
 */

import { toWatchedIncident, WATCHING_PATH } from '../../api'
import { displayName, instantMs, newestFirst, placeOf, startedAt } from '../../incident'
import { isInVietnam } from '../../map/vietMapConfig'
import type { CareApi } from '../../shared/careApi'
import { badResponse } from '../../shared/http'
import type { WatchedIncident } from '../../types'
import type { ConnectedAccount } from './accounts'

export const fetchIncidents = (api: CareApi, token: string, signal: AbortSignal): Promise<WatchedIncident[]> =>
  api.request(WATCHING_PATH, {
    token,
    signal,
    parse: (body) => {
      if (!Array.isArray(body)) throw badResponse()
      return body.flatMap((v) => toWatchedIncident(v) ?? [])
    },
  })

const isOpen = (i: WatchedIncident): boolean => i.status !== 'CLOSED' && i.closedAt === null

/**
 * Whether hospitals were asked for help with this incident (owner's rule, 2026-12-24): a check call that is ringing, or
 * an alert the family is still handling, is not the hospital's business and stays off its map. A status this web does
 * not know (null) counts as asked: something about hospitals did happen.
 */
const isWithHospital = (i: WatchedIncident): boolean => i.medical !== null && i.medical.status !== 'NONE'

/**
 * One account per person, from their newest incident: red while it is open and hospitals were asked. The place is that incident's own; an older
 * one is never used in its stead, since the person may have moved.
 */
export function realAccounts(incidents: readonly WatchedIncident[], now: number): ConnectedAccount[] {
  const byPerson = new Map<string, ConnectedAccount>()
  for (const i of newestFirst(incidents)) {
    const id = `real-${i.wearerUserId ?? i.incidentId}`
    if (byPerson.has(id)) continue
    const { best, address } = placeOf(i)
    const isAlert = isOpen(i) && isWithHospital(i)
    byPerson.set(id, {
      id,
      isReal: true,
      name: displayName(i),
      age: null,
      area: address ?? i.areaName,
      position: best && isInVietnam(best) ? best : null,
      heartRate: null,
      alert: isAlert
        ? { trigger: i.triggerKind, since: instantMs(i.medical?.requestedAt ?? null) ?? startedAt(i) ?? now }
        : null,
      request: isAlert && i.medical
        ? {
          requestedAt: i.medical.requestedAt,
          status: i.medical.status,
          hospital: i.medical.hospital?.name ?? null,
          acceptedAt: i.medical.acceptedAt,
        }
        : null,
    })
  }
  return [...byPerson.values()]
}
