'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { Icon } from '@/components/ui/Icon'
import { wallNow } from '@/lib/clock'
import type { SafetyApi } from './api'
import { sessionDismissedStore } from './family/dismissedClosed'
import { ClosedIncidentCard, IncidentCard } from './IncidentCard'
import { clockText } from './incident'
import { VI } from './text'
import { SafetyWatch } from './watchStore'

/** How often "5 phút trước" and the location ages are refreshed on screen. */
const NOW_TICK_MS = 10_000

const pageVisible = (): boolean => typeof document === 'undefined' || document.visibilityState !== 'hidden'

/** The real time, refreshed every `NOW_TICK_MS`, for the elapsed texts. */
function useNow(): number {
  const [now, setNow] = useState(wallNow)
  useEffect(() => {
    const id = setInterval(() => setNow(wallNow()), NOW_TICK_MS)
    return () => clearInterval(id)
  }, [])
  return now
}

/** Signed in: the watch status, the open incidents (newest first), the closed ones until dismissed, and a live region. */
export function WatchView({ api, token, onSignOut }: { api: SafetyApi; token: string; onSignOut: (expired: boolean) => void }) {
  const [watch] = useState(() => new SafetyWatch({
    api, token, now: wallNow, onUnauthorized: () => onSignOut(true), dismissed: sessionDismissedStore,
  }))
  const snap = useSyncExternalStore(watch.subscribe, watch.getSnapshot, watch.getSnapshot)
  const now = useNow()

  useEffect(() => {
    watch.start(pageVisible())
    const handleVisibility = () => watch.setVisible(pageVisible())
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      watch.stop()
    }
  }, [watch])

  const loading = snap.lastCheckedAt === null && !snap.stale
  // Only after a good check: before it, nothing is known (the stale line says so).
  const empty = snap.lastCheckedAt !== null && snap.incidents.length === 0 && snap.closed.length === 0

  return (
    <>
      <section className={`glass sf-bar c12${snap.stale ? ' is-stale' : ''}`} aria-label={VI.shell.title}>
        <span className="sf-bar-state">
          <span className="ic"><Icon name={snap.stale ? 'plug-zap' : 'refresh-cw'} /></span>
          {loading && VI.watch.checking}
          {!loading && !snap.stale && snap.lastCheckedAt !== null && VI.watch.lastChecked(clockText(snap.lastCheckedAt))}
          {snap.stale && <b>{VI.watch.staleTitle}</b>}
        </span>
        {snap.incidents.length > 0 && <span className="sf-count">{VI.watch.openCount(snap.incidents.length)}</span>}
        <button type="button" className="btn soft sm sf-out" onClick={() => onSignOut(false)}>{VI.signOut}</button>
        {snap.stale && (
          <p className="sf-stale-line" role="alert">
            {snap.lastCheckedAt !== null ? VI.watch.staleSince(clockText(snap.lastCheckedAt)) : VI.watch.staleNever}
          </p>
        )}
      </section>

      {empty && (
        <article className="glass card c12 idle sf-empty">
          <span className="li sf-empty-ic"><span className="ic"><Icon name="shield" /></span></span>
          <h2>{VI.watch.emptyTitle}</h2>
          <p>{VI.watch.emptyBody}</p>
          {snap.lastCheckedAt !== null && <p className="sf-checked">{VI.watch.lastChecked(clockText(snap.lastCheckedAt))}</p>}
        </article>
      )}

      {snap.incidents.map((i) => (
        <IncidentCard
          key={i.incidentId}
          incident={i}
          now={now}
          stale={snap.stale}
          answerState={snap.answers[i.incidentId]}
          medicalAction={snap.medicalActions[i.incidentId]}
          emergencyNotRecorded={snap.emergencyNotRecorded[i.incidentId] === true}
          actions={{
            answer: (a, options) => { void watch.answer(i.incidentId, a, options) },
            requestHospital: () => { void watch.requestHospital(i.incidentId) },
            cancelHospital: (reason) => { void watch.cancelHospital(i.incidentId, reason) },
            emergencyCalled: () => watch.emergencyCalled(i.incidentId),
          }}
        />
      ))}
      {snap.closed.map((c) => (
        <ClosedIncidentCard key={c.incident.incidentId} card={c} now={now} onDismiss={() => watch.dismiss(c.incident.incidentId)} />
      ))}

      <p className="sf-sr" role="status" aria-live="polite" aria-atomic="true">{snap.announcement?.text ?? ''}</p>
    </>
  )
}
