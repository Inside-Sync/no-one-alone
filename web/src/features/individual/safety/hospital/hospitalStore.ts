/**
 * The hospital board's state: the three lists, the case open in detail, the action being sent and what to tell staff.
 * React reads it with `useSyncExternalStore`; polling (shared/usePolling) calls `pollLists` and `pollDetail`.
 *
 * - Never two actions at once: a second press while one is being sent does nothing (double click guard).
 * - A response that started before an action finished is dropped, so a slow poll cannot undo what the action did
 *   (`version` goes up when an action ends). Responses of the same kind apply in the order they were asked.
 * - Identity lives only in `detail`, and only when the latest answer for that case said `identityVisible === true`.
 *   A later answer without it, a 404 or closing the detail drops it at once.
 * - `401` (and 403 without a known code) ends the session; `403 NOT_ORGANIZATION_MEMBER` shows the no-role card.
 */

import { isCareApiError, type CareApiError } from '../shared/http'
import type { HospitalApi } from './hospitalApi'
import { areaText, distanceText } from './hospitalRules'
import { HOSPITAL_VI } from './hospitalText'
import type { CaseAction, CaseSection, Disposition, HospitalCaseDetail, HospitalCaseSummary } from './hospitalTypes'

export interface SectionData {
  readonly cases: readonly HospitalCaseSummary[]
  /** Wall-clock time of the last good answer for this list, or null before the first. */
  readonly loadedAt: number | null
}

export type NoticeTone = 'done' | 'error'

export interface BoardNotice {
  readonly id: number
  readonly tone: NoticeTone
  readonly text: string
}

export interface PendingAction {
  readonly caseId: string
  readonly action: CaseAction
}

export interface BoardSnapshot {
  readonly section: CaseSection
  readonly lists: Readonly<Record<CaseSection, SectionData>>
  /** `serverTime - wallNow()` at the last list answer: waiting times use the server's clock. */
  readonly clockOffsetMs: number
  /** The case open in detail, or null for the list. */
  readonly selected: string | null
  /** The latest detail of `selected` (null while loading or after it went away). */
  readonly detail: HospitalCaseDetail | null
  /** The selected case is no longer visible to this hospital (404). */
  readonly detailGone: boolean
  readonly pending: PendingAction | null
  readonly notice: BoardNotice | null
  /** For the polite live region (`id` changes each time so the same text can be read again). */
  readonly announcement: { readonly id: number; readonly text: string } | null
}

export interface BoardDeps {
  readonly api: HospitalApi
  readonly now: () => number
  readonly onSignOut: (expired: boolean) => void
  readonly onForbidden: () => void
}

/** What an action carries besides the case: a reason (decline, withdraw) or a result (close). */
export type ActionInput =
  | { readonly action: 'accept' | 'dispatch' | 'arrived' }
  | { readonly action: 'decline'; readonly reason?: string }
  | { readonly action: 'withdraw'; readonly reason: string }
  | { readonly action: 'close'; readonly disposition: Disposition }

const EMPTY_SECTION: SectionData = { cases: [], loadedAt: null }

const INITIAL: BoardSnapshot = {
  section: 'open',
  lists: { open: EMPTY_SECTION, mine: EMPTY_SECTION, closed: EMPTY_SECTION },
  clockOffsetMs: 0,
  selected: null,
  detail: null,
  detailGone: false,
  pending: null,
  notice: null,
  announcement: null,
}

const DONE_TEXT: Readonly<Record<CaseAction, string>> = {
  accept: HOSPITAL_VI.notices.accepted,
  decline: HOSPITAL_VI.notices.declined,
  dispatch: HOSPITAL_VI.notices.dispatched,
  arrived: HOSPITAL_VI.notices.arrived,
  withdraw: HOSPITAL_VI.notices.withdrawn,
  close: HOSPITAL_VI.notices.closed,
}

const ALREADY_ACCEPTED = 'ALREADY_ACCEPTED'
const CASE_NOT_OPEN = 'CASE_NOT_OPEN'

const without = (cases: readonly HospitalCaseSummary[], caseId: string) => cases.filter((c) => c.caseId !== caseId)
const replaced = (cases: readonly HospitalCaseSummary[], next: HospitalCaseSummary) =>
  cases.map((c) => (c.caseId === next.caseId ? next : c))

export class HospitalBoard {
  private snap: BoardSnapshot = INITIAL
  private readonly listeners = new Set<() => void>()
  private readonly deps: BoardDeps
  /** Goes up when an action ends; a response asked for under an older version is dropped. */
  private version = 0
  private askSeq = 0
  private readonly appliedList: Record<CaseSection, number> = { open: 0, mine: 0, closed: 0 }
  private appliedDetail = 0
  private noticeId = 0
  private announceId = 0
  private openSeen: Set<string> | null = null
  /** The session or the membership ended: nothing more is sent. */
  private ended = false

  constructor(deps: BoardDeps) {
    this.deps = deps
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  getSnapshot = (): BoardSnapshot => this.snap

  /** The server's clock now (ms), from the wall clock and the last known offset. */
  serverNow(): number {
    return this.deps.now() + this.snap.clockOffsetMs
  }

  setSection(section: CaseSection): void {
    if (section === this.snap.section) return
    this.set({ section })
  }

  select(caseId: string): void {
    if (caseId === this.snap.selected) return
    this.appliedDetail = this.askSeq
    this.set({ selected: caseId, detail: null, detailGone: false })
  }

  /** Back to the list: the detail, and any identity in it, is dropped. */
  closeDetail(): void {
    this.appliedDetail = this.askSeq
    this.set({ selected: null, detail: null, detailGone: false })
  }

  /** A failed poll (the poller's `onError`): the end of the session or of the membership is handed over once. */
  handlePollError = (e: CareApiError): void => {
    this.handleSessionError(e)
  }

  dismissNotice(): void {
    if (this.snap.notice) this.set({ notice: null })
  }

  /**
   * One poll of the lists: the waiting list always (new cases must show up whatever list is on screen), and the list on
   * screen when it is another one (and `alsoMine`: the map shows both waiting and held cases). If the list on screen changed meanwhile, that one is asked too before returning.
   * Throws the first failure for the poller to report.
   */
  async pollLists(signal: AbortSignal, alsoMine = false): Promise<void> {
    const asked = new Set<CaseSection>()
    const ask = async (section: CaseSection) => {
      asked.add(section)
      await this.loadList(section, signal)
    }
    const first = new Set<CaseSection>(['open', this.snap.section])
    if (alsoMine) first.add('mine')
    await Promise.all([...first].map(ask))
    const now = this.snap.section
    if (!signal.aborted && !asked.has(now)) await ask(now)
  }

  /** One poll of the open detail. A 404 closes it (not a connection failure); other failures are thrown. */
  async pollDetail(signal: AbortSignal): Promise<void> {
    const caseId = this.snap.selected
    if (caseId === null) return
    await this.loadDetail(caseId, signal)
  }

  /** Sends an action for a case. Ignored while another action is being sent. */
  async act(caseId: string, input: ActionInput): Promise<void> {
    if (this.snap.pending || this.ended) return
    this.set({ pending: { caseId, action: input.action }, notice: null })
    try {
      await this.send(caseId, input)
      this.version += 1
      this.notify('done', DONE_TEXT[input.action])
    } catch (e) {
      this.version += 1
      this.handleActionError(caseId, input.action, e)
    } finally {
      this.set({ pending: null })
    }
    if (!this.ended) void this.reload()
  }

  // ---- internals ----------------------------------------------------------------------------------------------------

  private async send(caseId: string, input: ActionInput): Promise<void> {
    const { api } = this.deps
    switch (input.action) {
      case 'accept': {
        const detail = await api.accept(caseId)
        this.moveCase(caseId, 'open', 'mine', detail.case)
        this.set({ section: 'mine', selected: caseId, detail, detailGone: false })
        return
      }
      case 'decline':
        await api.decline(caseId, input.reason)
        this.removeCase(caseId)
        return
      case 'dispatch':
      case 'arrived': {
        const detail = await (input.action === 'dispatch' ? api.dispatch(caseId) : api.arrived(caseId))
        this.applyDetail(caseId, detail)
        return
      }
      case 'withdraw':
        await api.withdraw(caseId, input.reason)
        this.removeCase(caseId)
        return
      case 'close': {
        const detail = await api.close(caseId, input.disposition)
        this.moveCase(caseId, 'mine', 'closed', detail.case)
        this.applyDetail(caseId, detail)
        return
      }
    }
  }

  private handleActionError(caseId: string, action: CaseAction, e: unknown): void {
    if (!isCareApiError(e)) {
      this.notify('error', HOSPITAL_VI.notices.server)
      return
    }
    if (this.handleSessionError(e)) return
    switch (e.kind) {
      case 'aborted':
        return
      case 'notFound':
        this.removeCase(caseId)
        this.notify('error', HOSPITAL_VI.notices.notFound)
        return
      case 'conflict':
        if (e.errorCode === ALREADY_ACCEPTED) {
          this.removeCase(caseId)
          this.notify('error', HOSPITAL_VI.notices.alreadyAccepted)
        } else if (e.errorCode === CASE_NOT_OPEN && action === 'accept') {
          this.removeCase(caseId)
          this.notify('error', HOSPITAL_VI.notices.notOpen)
        } else {
          this.notify('error', e.errorCode === CASE_NOT_OPEN ? HOSPITAL_VI.notices.notOpen : HOSPITAL_VI.notices.stateInvalid)
        }
        return
      case 'badRequest':
        this.notify('error', HOSPITAL_VI.notices.badRequest)
        return
      case 'network':
        this.notify('error', HOSPITAL_VI.notices.network)
        return
      default:
        this.notify('error', HOSPITAL_VI.notices.server)
    }
  }

  /** Session over or membership gone: hand over to the role gate. True when handled. */
  private handleSessionError(e: CareApiError): boolean {
    if (e.kind !== 'unauthorized' && e.kind !== 'forbidden') return false
    if (this.ended) return true
    this.ended = true
    if (e.kind === 'unauthorized') this.deps.onSignOut(true)
    else this.deps.onForbidden()
    return true
  }

  /**
   * After an action: fresh lists and detail at once rather than at the next poll. Failures here are not shown: the
   * regular poll runs every few seconds and reports them; only the end of the session is acted on.
   */
  private async reload(): Promise<void> {
    const ctrl = new AbortController()
    const jobs: Array<Promise<void>> = [this.loadList('open', ctrl.signal)]
    if (this.snap.section !== 'open') jobs.push(this.loadList(this.snap.section, ctrl.signal))
    if (this.snap.selected !== null) jobs.push(this.loadDetail(this.snap.selected, ctrl.signal))
    const results = await Promise.allSettled(jobs)
    for (const r of results) {
      if (r.status === 'rejected' && isCareApiError(r.reason) && this.handleSessionError(r.reason)) return
    }
  }

  private async loadList(section: CaseSection, signal: AbortSignal): Promise<void> {
    const version = this.version
    const seq = ++this.askSeq
    const list = await this.deps.api.list(section, signal)
    if (signal.aborted || version !== this.version || seq <= this.appliedList[section]) return
    this.appliedList[section] = seq
    const now = this.deps.now()
    const lists = { ...this.snap.lists, [section]: { cases: list.cases, loadedAt: now } }
    const clockOffsetMs = list.serverTimeMs === null ? this.snap.clockOffsetMs : list.serverTimeMs - now
    this.set({ lists, clockOffsetMs })
    if (section === 'open') this.announceNew(list.cases)
  }

  private async loadDetail(caseId: string, signal: AbortSignal): Promise<void> {
    const version = this.version
    const seq = ++this.askSeq
    try {
      const detail = await this.deps.api.detail(caseId, signal)
      if (signal.aborted || version !== this.version || seq <= this.appliedDetail || this.snap.selected !== caseId) return
      this.appliedDetail = seq
      this.applyDetail(caseId, detail)
    } catch (e) {
      if (!isCareApiError(e) || e.kind !== 'notFound') throw e
      if (signal.aborted || version !== this.version || this.snap.selected !== caseId) return
      this.appliedDetail = seq
      // Gone for this hospital: no identity may stay on screen.
      this.removeCase(caseId)
      this.set({ selected: caseId, detail: null, detailGone: true })
    }
  }

  /** The detail replaces the old one whole (identity included or dropped), and the case is updated in its list. */
  private applyDetail(caseId: string, detail: HospitalCaseDetail): void {
    const lists = { ...this.snap.lists }
    for (const s of Object.keys(lists) as CaseSection[]) {
      const data = lists[s]
      if (data.cases.some((c) => c.caseId === caseId)) lists[s] = { ...data, cases: replaced(data.cases, detail.case) }
    }
    const patch: Partial<BoardSnapshot> = { lists }
    if (this.snap.selected === caseId) Object.assign(patch, { detail, detailGone: false })
    this.set(patch)
  }

  private moveCase(caseId: string, from: CaseSection, to: CaseSection, next: HospitalCaseSummary): void {
    const lists = { ...this.snap.lists }
    lists[from] = { ...lists[from], cases: without(lists[from].cases, caseId) }
    lists[to] = { ...lists[to], cases: [next, ...without(lists[to].cases, caseId)] }
    this.set({ lists })
  }

  /** Out of every list; the detail closes if it was this case (identity dropped). */
  private removeCase(caseId: string): void {
    const lists = { ...this.snap.lists }
    for (const s of Object.keys(lists) as CaseSection[]) lists[s] = { ...lists[s], cases: without(lists[s].cases, caseId) }
    const patch: Partial<BoardSnapshot> = { lists }
    if (this.snap.selected === caseId) Object.assign(patch, { selected: null, detail: null, detailGone: false })
    this.set(patch)
  }

  private announceNew(cases: readonly HospitalCaseSummary[]): void {
    const ids = new Set(cases.map((c) => c.caseId))
    const seen = this.openSeen
    this.openSeen = ids
    if (seen === null) {
      if (cases.length > 0) this.announce(HOSPITAL_VI.announce.firstLoad(cases.length))
      return
    }
    const fresh = cases.filter((c) => !seen.has(c.caseId))
    if (fresh.length === 1) {
      const c = fresh[0]
      this.announce(HOSPITAL_VI.announce.newCase(`${areaText(c.areaName)}, ${distanceText(c.approxDistanceKm).toLowerCase()}`))
    } else if (fresh.length > 1) {
      this.announce(HOSPITAL_VI.announce.newCases(fresh.length))
    }
  }

  private announce(text: string): void {
    this.set({ announcement: { id: ++this.announceId, text } })
  }

  private notify(tone: NoticeTone, text: string): void {
    this.set({ notice: { id: ++this.noticeId, tone, text } })
  }

  private set(patch: Partial<BoardSnapshot>): void {
    this.snap = { ...this.snap, ...patch }
    for (const fn of this.listeners) fn()
  }
}
