'use client'

import { useRef, type KeyboardEvent } from 'react'
import { Icon } from '@/components/ui/Icon'
import { CaseCard } from './CaseCard'
import { sortCases } from './hospitalRules'
import type { ActionInput, PendingAction, SectionData } from './hospitalStore'
import { HOSPITAL_VI } from './hospitalText'
import { CASE_SECTIONS, type CaseSection } from './hospitalTypes'

const tabId = (s: CaseSection) => `hsTab-${s}`
const SECTION_PANEL_ID = 'hsSectionPanel'

export interface SectionTabsProps {
  readonly section: CaseSection
  /** Cases per list, or null for a list not loaded yet. */
  readonly counts: Readonly<Record<CaseSection, number | null>>
  readonly onSelect: (section: CaseSection) => void
}

/** "Chờ nhận · Đang xử lý · Đã xong" as tabs: one tab stop, arrow keys move between them. */
export function SectionTabs({ section, counts, onSelect }: SectionTabsProps) {
  const refs = useRef<Partial<Record<CaseSection, HTMLButtonElement | null>>>({})

  const handleKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = CASE_SECTIONS.indexOf(section)
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    const next = step !== 0
      ? CASE_SECTIONS[(i + step + CASE_SECTIONS.length) % CASE_SECTIONS.length]
      : e.key === 'Home' ? CASE_SECTIONS[0] : e.key === 'End' ? CASE_SECTIONS[CASE_SECTIONS.length - 1] : null
    if (next === null) return
    e.preventDefault()
    onSelect(next)
    refs.current[next]?.focus()
  }

  return (
    <div className="glass hs-tabs c12" role="tablist" aria-label={HOSPITAL_VI.sections.label} onKeyDown={handleKey}>
      {CASE_SECTIONS.map((s) => {
        const count = counts[s]
        const urgent = s === 'open' && count !== null && count > 0
        return (
          <button
            key={s}
            ref={(el) => { refs.current[s] = el }}
            id={tabId(s)}
            type="button"
            role="tab"
            aria-selected={s === section}
            aria-controls={SECTION_PANEL_ID}
            tabIndex={s === section ? 0 : -1}
            className={`hs-tab${s === section ? ' is-current' : ''}`}
            onClick={() => onSelect(s)}
          >
            {HOSPITAL_VI.sections.name[s]}
            {count !== null && s !== 'closed' && <span className={`hs-tab-count${urgent ? ' is-urgent' : ''}`}>{count}</span>}
          </button>
        )
      })}
    </div>
  )
}

export interface CaseListProps {
  readonly section: CaseSection
  readonly data: SectionData
  readonly clockOffsetMs: number
  readonly selected: string | null
  readonly pending: PendingAction | null
  readonly locked: boolean
  readonly onAction: (caseId: string, input: ActionInput) => void
  readonly onOpen: (caseId: string) => void
}

/** The cases of one list, most urgent first, keyed by case so cards keep their place between polls. */
export function CaseList({ section, data, clockOffsetMs, selected, pending, locked, onAction, onOpen }: CaseListProps) {
  const cases = sortCases(section, data.cases)
  return (
    <div className="hs-list" id={SECTION_PANEL_ID} role="tabpanel" aria-labelledby={tabId(section)}>
      {data.loadedAt === null && cases.length === 0 && (
        <p className="glass card hs-empty sf-note" role="status"><span className="ic"><Icon name="refresh-cw" /></span>{HOSPITAL_VI.sections.loading}</p>
      )}
      {data.loadedAt !== null && cases.length === 0 && (
        <p className="glass card hs-empty sf-note"><span className="ic"><Icon name="shield" /></span>{HOSPITAL_VI.sections.empty[section]}</p>
      )}
      {cases.map((c) => (
        <CaseCard
          key={c.caseId}
          c={c}
          clockOffsetMs={clockOffsetMs}
          selected={c.caseId === selected}
          pending={pending}
          locked={locked}
          onAccept={() => onAction(c.caseId, { action: 'accept' })}
          onDecline={(reason) => onAction(c.caseId, { action: 'decline', reason })}
          onOpen={() => onOpen(c.caseId)}
        />
      ))}
    </div>
  )
}
