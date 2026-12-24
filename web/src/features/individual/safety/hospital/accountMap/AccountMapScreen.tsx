'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { wallNow } from '@/lib/clock'
import { elapsedText, triggerText } from '../../incident'
import type { AccountMapView, AccountPin } from '../../map/accountMapView'
import { MapFrame } from '../../map/MapFrame'
import { PERSON_PATHS } from '../../map/personGlyph'
import { MAP_VI } from '../../map/mapText'
import { vietMapEnabled } from '../../map/vietMapConfig'
import type { CareApi } from '../../shared/careApi'
import { usePolling } from '../../shared/usePolling'
import { accountCases, isHandled, type AccountCase, type CaseDesk } from './accountCase'
import { AccountCasePanel } from './AccountCasePanel'
import { ACCOUNT_MAP_VI as T } from './accountMapText'
import { alertsFirst, clearAlert, raiseAlert, sampleAccounts, type ConnectedAccount } from './accounts'
import { stateText } from '../hospitalRules'
import { fetchIncidents, realAccounts } from './realAccounts'
import './accountMap.css'

const NOW_TICK_MS = 10_000
/** Real incidents are asked again this often. */
const REAL_POLL_MS = 5_000
/** "Thử cảnh báo" walks the list in steps, so alerts appear in different parts of the city. */
const SIMULATE_STEP = 7

const statusOf = (a: ConnectedAccount) => (a.alert ? triggerText({ triggerKind: a.alert.trigger }) : T.status.ok)

/** Who has the case, in a few words; null while nobody does. */
const handledText = (v: AccountCase | undefined): string | null => {
  if (v === undefined || !isHandled(v)) return null
  if (v.kind === 'taken') return T.request.pinTaken(v.hospital)
  return v.kind === 'case' ? stateText(v.c) : null
}

/** The same person as on the map, for the legend and the list. */
const PersonKey = ({ isAlert, isTaken = false }: { isAlert: boolean; isTaken?: boolean }) => (
  <i aria-hidden="true" className={`am-key${isAlert ? ' is-alert' : ''}${isTaken ? ' is-handled' : ''}`}>
    <svg viewBox="0 0 24 24">{PERSON_PATHS.map((d) => <path key={d} d={d} />)}</svg>
  </i>
)

const openMap = async (host: HTMLElement, onTilesUnavailable: (isUnavailable: boolean) => void): Promise<AccountMapView> => {
  const { createAccountMap } = await import('../../map/accountMapView')
  return createAccountMap(host, { labels: MAP_VI, onTilesUnavailable })
}

/**
 * The map of the accounts connected to the hospital: a small teal person each, and a large red pulsing one with the name
 * for whoever has an alert. The list beside it says the same in words, alerts on top. Real incidents (realAccounts.ts)
 * stand among sample people (accounts.ts). An alert that is a case of this hospital carries its buttons (accountCase.ts).
 */
export function AccountMapScreen({ api, token, desk }: { api: CareApi; token: string; desk: CaseDesk }) {
  const [samples, setSamples] = useState(() => sampleAccounts(wallNow()))
  const [real, setReal] = useState<readonly ConnectedAccount[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [now, setNow] = useState(wallNow)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    const id = setInterval(() => setNow(wallNow()), NOW_TICK_MS)
    return () => clearInterval(id)
  }, [])

  // The hospital's own lists are polled beside this and end the session when it expires.
  const poll = usePolling(async (signal) => {
    const incidents = await fetchIncidents(api, token, signal)
    if (signal.aborted) return
    const at = wallNow()
    const next = realAccounts(incidents, at)
    const wasAlert = new Set(real.filter((a) => a.alert).map((a) => a.id))
    const fresh = next.filter((a) => a.alert && !wasAlert.has(a.id))
    setNow(at)
    setReal(next)
    if (fresh.length > 0) setAnnouncement(fresh.map((a) => T.newAlert(a.name, a.area)).join(' '))
  }, REAL_POLL_MS)

  const accounts = useMemo(() => [...real, ...samples], [real, samples])
  const cases = useMemo(() => accountCases(real, desk.open, desk.mine), [real, desk.open, desk.mine])

  const draw = useCallback((view: AccountMapView) => {
    const pins: AccountPin[] = accounts.flatMap((a) => {
      if (!a.position) return []
      const note = handledText(cases.get(a.id))
      const label = T.marker(a.name, note ? `${statusOf(a)}. ${note}` : statusOf(a))
      return [{ id: a.id, ...a.position, name: a.name, isAlert: a.alert !== null, isHandled: note !== null, note, label }]
    })
    view.update(pins, selected, setSelected)
  }, [accounts, cases, selected])

  const alerts = accounts.filter((a) => a.alert !== null).length
  const calm = samples.filter((a) => a.alert === null)

  /** Samples only. The chosen person, else the next one without an alert; high and low heart rate take turns. */
  const handleSimulate = () => {
    const target = calm.find((a) => a.id === selected) ?? calm[(alerts * SIMULATE_STEP) % calm.length]
    if (!target) return
    const at = wallNow()
    setNow(at)
    setSamples(raiseAlert(samples, target.id, alerts % 2 === 0 ? 'HEART_RATE_HIGH' : 'HEART_RATE_LOW', at))
    setSelected(target.id)
    setAnnouncement(T.newAlert(target.name, target.area))
  }
  const handleClear = (a: ConnectedAccount) => {
    setSamples(clearAlert(samples, a.id))
    setAnnouncement(T.cleared(a.name))
  }

  return (
    <section className="glass card c12 am" aria-labelledby="amTitle">
      <div className="am-head">
        <h2 id="amTitle">{T.title}</h2>
        <span className={`hs-state ${alerts > 0 ? 'is-act' : 'is-there'}`}>
          <span className="ic"><Icon name={alerts > 0 ? 'triangle-alert' : 'circle-check'} /></span>{T.alertCount(alerts)}
        </span>
        <span className="hs-muted">{T.connectedCount(accounts.length)}</span>
        <button type="button" className="btn soft am-try" disabled={calm.length === 0} onClick={handleSimulate}>
          <span className="ic"><Icon name="siren" /></span>{T.simulate}
        </button>
      </div>
      <p className="hs-neutral" role="note">{T.sample}</p>
      {poll.failing && <p className="sf-stale-line" role="alert">{T.realFailed}</p>}

      <div className="am-body">
        <div className="am-map">
          {vietMapEnabled()
            ? <MapFrame ariaLabel={T.mapLabel} open={openMap} draw={draw} />
            : <p className="hs-neutral">{T.noMap}</p>}
          <ul className="vm-legend" aria-label={T.legend}>
            <li><PersonKey isAlert={false} />{T.status.ok}</li>
            <li><PersonKey isAlert />{T.status.alert}</li>
            <li><PersonKey isAlert isTaken />{T.status.handled}</li>
          </ul>
        </div>

        <ul className="am-list" aria-label={T.list}>
          {alertsFirst(accounts).map((a) => {
            const view = cases.get(a.id)
            return (
            <li key={a.id} className={`am-item${a.alert ? ' is-alert' : ''}${a.id === selected ? ' is-selected' : ''}`}>
              <button type="button" className="am-pick" aria-pressed={a.id === selected} onClick={() => setSelected(a.id)}>
                <PersonKey isAlert={a.alert !== null} isTaken={isHandled(view)} />
                <span className="am-who">
                  <b>{a.name}{a.isReal && <em className="am-real">{T.real}</em>}</b>
                  <small>{T.person(a.age, a.area)}</small>
                  {!a.position && <small>{T.noPosition}</small>}
                  {a.alert && <span className="am-why">{statusOf(a)}. {T.since(elapsedText(a.alert.since, now))}</span>}
                </span>
                {a.heartRate !== null && <span className="am-bpm">{T.heartRate(a.heartRate)}</span>}
              </button>
              {view && <AccountCasePanel name={a.name} view={view} desk={{ ...desk, locked: desk.locked || poll.failing }} />}
              {a.alert && !a.isReal && a.id === selected && (
                <button type="button" className="btn soft sm am-clear" onClick={() => handleClear(a)}>{T.clear}</button>
              )}
            </li>
            )
          })}
        </ul>
      </div>
      <p className="sf-sr" role="status" aria-live="assertive" aria-atomic="true">{announcement}</p>
    </section>
  )
}
