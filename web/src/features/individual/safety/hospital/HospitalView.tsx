'use client'

import { useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { Icon } from '@/components/ui/Icon'
import { wallNow } from '@/lib/clock'
import { clockText } from '../incident'
import type { RoleViewProps } from '../roles/RoleGate'
import { SHARED_VI } from '../shared/sharedText'
import { usePolling } from '../shared/usePolling'
import { AccountMapScreen } from './accountMap/AccountMapScreen'
import { ScreenSwitch } from './accountMap/ScreenSwitch'
import { useHospitalScreen, type HospitalScreen } from './accountMap/screen'
import { CaseDetail } from './CaseDetail'
import { CaseList, SectionTabs } from './CaseList'
import { createHospitalApi } from './hospitalApi'
import { openButtonId } from './hospitalRules'
import { HospitalBoard, type ActionInput } from './hospitalStore'
import { HOSPITAL_VI } from './hospitalText'
import type { CaseSection } from './hospitalTypes'
import './hospital.css'

/** The lists are asked again this often (plan W3). */
const LIST_POLL_MS = 5_000

/**
 * The hospital view of the Safety calls tab: the fixed "keep this page open" strip, the three lists (waiting, held,
 * finished) and the open case, or the map of connected accounts. The lists are polled on both screens. The role gate has already checked the membership; every endpoint checks it again.
 */
export function HospitalView({ api, token, organization, onSignOut, onForbidden }: RoleViewProps) {
  const [board] = useState(() => new HospitalBoard({ api: createHospitalApi(api, token), now: wallNow, onSignOut, onForbidden }))
  const snap = useSyncExternalStore(board.subscribe, board.getSnapshot, board.getSnapshot)
  const [screen, setScreen] = useHospitalScreen()
  const lists = usePolling((signal) => board.pollLists(signal, screen === 'map'), LIST_POLL_MS, { onError: board.handlePollError })

  const openList = snap.lists.open
  const loading = lists.lastOkAt === null && !lists.failing
  const selected = snap.selected
  const selectedSummary = selected === null
    ? null
    : Object.values(snap.lists).flatMap((l) => l.cases).find((c) => c.caseId === selected) ?? null

  const handleSection = (section: CaseSection) => {
    board.setSection(section)
    lists.refresh()
  }
  const handleAction = (caseId: string, input: ActionInput) => { void board.act(caseId, input) }
  const handleScreen = (next: HospitalScreen) => {
    // Rendered first, so the refresh already asks for what the new screen needs.
    flushSync(() => setScreen(next))
    lists.refresh()
  }
  const handleOpenFromMap = (caseId: string) => {
    // Asked again from the start: what was read when the case was taken may be old by now.
    board.closeDetail()
    board.setSection('mine')
    board.select(caseId)
    handleScreen('cases')
  }
  const handleBack = () => {
    flushSync(() => board.closeDetail())
    if (selected) document.getElementById(openButtonId(selected))?.focus()
  }

  return (
    <>
      <section className={`glass sf-bar c12 hs-bar${lists.failing ? ' is-stale' : ''}`} aria-label={organization.name}>
        <p className="hs-keep"><span className="ic"><Icon name="bell" /></span>{HOSPITAL_VI.keepOpen}</p>
        <span className="sf-bar-state hs-org"><span className="ic"><Icon name="hospital" /></span><b>{organization.name}</b></span>
        <span className="sf-bar-state">
          <span className="ic"><Icon name={lists.failing ? 'plug-zap' : 'refresh-cw'} /></span>
          {loading && HOSPITAL_VI.bar.checking}
          {!loading && !lists.failing && lists.lastOkAt !== null && SHARED_VI.lastChecked(clockText(lists.lastOkAt))}
          {lists.failing && <b>{HOSPITAL_VI.bar.stale}</b>}
        </span>
        <button type="button" className="btn soft sm sf-out" onClick={() => onSignOut(false)}>{SHARED_VI.signOut}</button>
        {lists.failing && (
          <p className="sf-stale-line" role="alert">
            {lists.lastOkAt !== null ? SHARED_VI.staleSince(clockText(lists.lastOkAt)) : SHARED_VI.staleNever}
          </p>
        )}
      </section>

      <ScreenSwitch screen={screen} waiting={openList.cases.length} onSelect={handleScreen} />

      {snap.notice && (
        <div key={snap.notice.id} className={`c12 hs-notice is-${snap.notice.tone}`} role={snap.notice.tone === 'error' ? 'alert' : 'status'}>
          <span className="ic"><Icon name={snap.notice.tone === 'error' ? 'triangle-alert' : 'circle-check'} /></span>
          <span className="hs-notice-text">{snap.notice.text}</span>
          <button type="button" className="btn soft sm hs-notice-x" aria-label={HOSPITAL_VI.notices.dismiss} onClick={() => board.dismissNotice()}>
            <span className="ic"><Icon name="x" /></span>
          </button>
        </div>
      )}

      {screen === 'map' && (
        <AccountMapScreen
          api={api}
          token={token}
          desk={{
            open: openList,
            mine: snap.lists.mine,
            pending: snap.pending,
            locked: lists.failing,
            onAction: handleAction,
            onOpen: handleOpenFromMap,
          }}
        />
      )}
      {screen === 'cases' && <SectionTabs
        section={snap.section}
        counts={{
          open: openList.loadedAt === null ? null : openList.cases.length,
          mine: snap.lists.mine.loadedAt === null ? null : snap.lists.mine.cases.length,
          closed: null,
        }}
        onSelect={handleSection}
      />}

      {screen === 'cases' && <div className={`c12 hs-board${selected ? ' has-detail' : ''}`}>
        <CaseList
          section={snap.section}
          data={snap.lists[snap.section]}
          clockOffsetMs={snap.clockOffsetMs}
          selected={selected}
          pending={snap.pending}
          locked={lists.failing}
          onAction={handleAction}
          onOpen={(caseId) => board.select(caseId)}
        />
        {selected && (
          <CaseDetail
            key={selected}
            summary={selectedSummary}
            detail={snap.detail}
            gone={snap.detailGone}
            clockOffsetMs={snap.clockOffsetMs}
            pending={snap.pending}
            listsFailing={lists.failing}
            pollDetail={(signal) => board.pollDetail(signal)}
            onPollError={board.handlePollError}
            onAction={(input) => handleAction(selected, input)}
            onBack={handleBack}
          />
        )}
      </div>}

      <p className="sf-sr" role="status" aria-live="polite" aria-atomic="true">{snap.announcement?.text ?? ''}</p>
    </>
  )
}
