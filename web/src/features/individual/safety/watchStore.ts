/**
 * The helper's live list of safety incidents, polled from InsideSync (open ones, and those closed in the last 30 minutes).
 *
 * - Polls every `POLL_INTERVAL_MS` while the browser tab is visible; stops (and aborts the request) while it is hidden.
 * - Never two polls at once; `stop()` aborts everything in flight.
 * - A failed poll keeps the last data and marks it stale since the last good check; polling goes on.
 * - A poll that started before a confirmed action cannot overwrite its result: answers and hospital actions carry a
 *   sequence number, and only a poll that left after them is the server's word.
 * - An action with no answer in time (or an unreadable one) may still have reached the backend: it is marked
 *   unconfirmed, never failed, and the next poll that left after it settles what is shown.
 * - A CLOSED incident from the server becomes a closed card with the server's reason and time. One that simply leaves
 *   the list (older backend) becomes a closed card without a reason. A dismissed card stays dismissed (also across a
 *   reload, through `dismissed`); one closed before this page saw it open is shown quietly, never announced as new.
 * - 401/403 calls `onUnauthorized` once and stops.
 */

import { isSafetyApiError, type AnswerOptions, type SafetyApi } from './api'
import { hospitalRequestReason, prompt115Text } from './family/medical'
import { MEDICAL_VI } from './family/medicalText'
import { displayName, instantMs, newestFirst, reasonText } from './incident'
import { VI } from './text'
import type {
  CannotRequestReason, HelperAnswer, HospitalCancelReason, IncidentStatus, MedicalView, MyResponse, WatchedIncident,
} from './types'
import { CANNOT_REQUEST_REASONS } from './types'
import { oneOf } from './shared/http'

export const POLL_INTERVAL_MS = 5_000
/** The backend returns closed incidents for 30 minutes; anything older that it still sends is not shown as news. */
export const RECENTLY_CLOSED_MS = 30 * 60_000

export const HOSPITAL_SHARING_NOT_CONSENTED = 'HOSPITAL_SHARING_NOT_CONSENTED'
export const HOSPITAL_REQUEST_NOT_ALLOWED = 'HOSPITAL_REQUEST_NOT_ALLOWED'

export interface ClosedCard {
  readonly incident: WatchedIncident
  /** The server's close time when it sent one, else when this page saw the alert leave the list. */
  readonly closedAt: number
  /** This helper closed it ("Đã kiểm tra, mọi việc ổn", confirmed by the server). */
  readonly byMe: boolean
  /** This helper closed it and the hospital request was cancelled with it. */
  readonly cancelledHospital: boolean
}

/** Per incident: the answer being sent, the one that failed or is unconfirmed, or a note after a RESOLVED that left it open. */
export interface AnswerState {
  readonly sending?: HelperAnswer
  readonly failed?: HelperAnswer
  /** No answer in time: it may have been saved. A re-check is under way. */
  readonly unconfirmed?: HelperAnswer
  readonly stillOpen?: boolean
}

export type MedicalActionKind = 'request' | 'cancel'

/** A definite refusal of a hospital action (409/404/400), or a server error. */
export type MedicalActionError =
  | { readonly kind: 'notConsented' }
  | { readonly kind: 'notAllowed'; readonly reason: CannotRequestReason | null }
  | { readonly kind: 'rejected' }
  | { readonly kind: 'notFound' }
  | { readonly kind: 'failed' }

/** Per incident: the hospital action being sent, an unconfirmed one, a re-check done, or an error. */
export interface MedicalActionState {
  readonly sending?: MedicalActionKind
  readonly unconfirmed?: MedicalActionKind
  readonly rechecked?: boolean
  readonly error?: MedicalActionError
}

export interface WatchSnapshot {
  readonly incidents: readonly WatchedIncident[]
  readonly closed: readonly ClosedCard[]
  /** Time of the last successful poll, or null before the first. */
  readonly lastCheckedAt: number | null
  /** True while the latest poll failed (the data shown is from `lastCheckedAt`). */
  readonly stale: boolean
  readonly answers: Readonly<Record<string, AnswerState>>
  readonly medicalActions: Readonly<Record<string, MedicalActionState>>
  /** Incidents where "Gọi 115" was pressed but InsideSync could not record it (the phone call itself is not affected). */
  readonly emergencyNotRecorded: Readonly<Record<string, true>>
  /** The latest status change to read out (`id` changes each time, so the same text can be announced again). */
  readonly announcement: { readonly id: number; readonly text: string } | null
}

/** Where dismissed closed cards are remembered (sessionStorage in the page; nothing in tests). */
export interface DismissedStore {
  load(): readonly string[]
  save(ids: readonly string[]): void
}

export interface WatchDeps {
  readonly api: SafetyApi
  readonly token: string
  readonly now: () => number
  readonly onUnauthorized: () => void
  readonly intervalMs?: number
  readonly dismissed?: DismissedStore
}

interface ConfirmedAnswer { readonly seq: number; readonly status: IncidentStatus | null; readonly myResponse: MyResponse | null }
interface ConfirmedMedical { readonly seq: number; readonly medical: MedicalView }
interface AnswerRecheck { readonly seq: number; readonly answer: HelperAnswer }

const EMPTY: WatchSnapshot = {
  incidents: [], closed: [], lastCheckedAt: null, stale: false, answers: {}, medicalActions: {}, emergencyNotRecorded: {}, announcement: null,
}

const without = <T>(record: Readonly<Record<string, T>>, id: string): Record<string, T> => {
  const next = { ...record }
  delete next[id]
  return next
}

const isUnconfirmed = (e: unknown): boolean => isSafetyApiError(e) && (e.kind === 'network' || e.kind === 'badResponse')

export class SafetyWatch {
  private snap: WatchSnapshot = EMPTY
  private readonly listeners = new Set<() => void>()
  private readonly deps: WatchDeps
  private running = false
  private visible = true
  private timer: ReturnType<typeof setTimeout> | undefined
  private poll: AbortController | null = null
  private readonly sends = new Map<string, AbortController>()
  private readonly medicalSends = new Map<string, AbortController>()
  private readonly emergencySends = new Set<string>()
  /** Answers the server confirmed, newer than any poll that started before them. */
  private readonly confirmed = new Map<string, ConfirmedAnswer>()
  /** Hospital views the server returned for an action, newer than any poll that started before them. */
  private readonly confirmedMedical = new Map<string, ConfirmedMedical>()
  /** Actions with no answer in time (value: the sequence number then): settled by the first poll that left after them. */
  private readonly answerRechecks = new Map<string, AnswerRecheck>()
  private readonly medicalRechecks = new Map<string, number>()
  private seq = 0
  private announceId = 0
  private readonly seen = new Set<string>()
  private readonly dismissed: Set<string>
  private unauthorized = false

  constructor(deps: WatchDeps) {
    this.deps = deps
    this.dismissed = new Set(deps.dismissed?.load() ?? [])
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  getSnapshot = (): WatchSnapshot => this.snap

  start(visible = true): void {
    if (this.running) return
    this.running = true
    this.visible = visible
    if (visible) void this.tick()
  }

  stop(): void {
    this.running = false
    clearTimeout(this.timer)
    this.timer = undefined
    this.poll?.abort()
    this.poll = null
    for (const c of this.sends.values()) c.abort()
    this.sends.clear()
    for (const c of this.medicalSends.values()) c.abort()
    this.medicalSends.clear()
  }

  /** The browser tab was shown or hidden: poll at once when shown, stop while hidden. */
  setVisible(visible: boolean): void {
    if (visible === this.visible) return
    this.visible = visible
    if (!visible) {
      clearTimeout(this.timer)
      this.timer = undefined
      this.poll?.abort()
      this.poll = null
      return
    }
    if (this.running) void this.tick()
  }

  /** Check now (the retry button and tests). Does nothing while a poll is in flight. */
  refresh(): void {
    if (this.running && this.visible) void this.tick()
  }

  /** Hides a closed card for good (an open alert is never hidden: it comes back if it reopens). */
  dismiss(incidentId: string): void {
    this.dismissed.add(incidentId)
    this.deps.dismissed?.save([...this.dismissed])
    this.set({ closed: this.snap.closed.filter((c) => c.incident.incidentId !== incidentId) })
  }

  async answer(incidentId: string, answer: HelperAnswer, options?: AnswerOptions): Promise<void> {
    if (!this.running || this.sends.has(incidentId)) return
    const ctrl = new AbortController()
    this.sends.set(incidentId, ctrl)
    this.answerRechecks.delete(incidentId)
    this.setAnswer(incidentId, { sending: answer })
    try {
      const r = await this.deps.api.answer(this.deps.token, incidentId, answer, ctrl.signal, options)
      if (!this.running) return
      this.seq += 1
      const myResponse = r.myResponse ?? answer
      this.confirmed.set(incidentId, { seq: this.seq, status: r.status, myResponse })
      const current = this.snap.incidents.find((i) => i.incidentId === incidentId)
      if (r.status === 'CLOSED') {
        const byMe = answer === 'RESOLVED' && r.closeReason === 'HELPER_RESOLVED'
        const base = current ?? this.snap.closed.find((c) => c.incident.incidentId === incidentId)?.incident
        this.setAnswer(incidentId, null)
        if (base) {
          this.close([{ ...base, status: 'CLOSED', myResponse, closeReason: r.closeReason ?? base.closeReason }], {
            byMe, cancelledHospital: byMe && options?.cancelHospital === true,
          })
        }
        return
      }
      this.set({
        incidents: this.snap.incidents.map((i) => (i.incidentId === incidentId ? { ...i, status: r.status ?? i.status, myResponse } : i)),
        answers: { ...this.snap.answers, [incidentId]: answer === 'RESOLVED' ? { stillOpen: true } : {} },
        announcement: this.announce(VI.announce.sent(VI.answer.label[answer])),
      })
    } catch (e) {
      if (!this.running || (isSafetyApiError(e) && e.kind === 'aborted')) return
      if (isSafetyApiError(e) && e.kind === 'unauthorized') { this.signOut(); return }
      if (isUnconfirmed(e)) {
        this.seq += 1
        this.answerRechecks.set(incidentId, { seq: this.seq, answer })
        this.setAnswer(incidentId, { unconfirmed: answer })
        this.refresh()
        return
      }
      this.setAnswer(incidentId, { failed: answer })
    } finally {
      if (this.sends.get(incidentId) === ctrl) this.sends.delete(incidentId)
    }
  }

  /** "Báo bệnh viện", after the helper confirmed. */
  requestHospital(incidentId: string): Promise<void> {
    const incident = this.snap.incidents.find((i) => i.incidentId === incidentId)
    if (!incident) return Promise.resolve()
    return this.medicalAction(incidentId, 'request', (signal) =>
      this.deps.api.requestHospital(this.deps.token, incidentId, hospitalRequestReason(incident), signal))
  }

  /** "Huỷ yêu cầu bệnh viện", after the helper confirmed and picked a reason. */
  cancelHospital(incidentId: string, reason: HospitalCancelReason): Promise<void> {
    return this.medicalAction(incidentId, 'cancel', (signal) => this.deps.api.cancelHospital(this.deps.token, incidentId, reason, signal))
  }

  /**
   * "Gọi 115" was pressed: records it on InsideSync without waiting. The page opens `tel:115` in the same click, so
   * nothing here can hold up or block the call. Not aborted by `stop()`: the record should still arrive.
   */
  emergencyCalled(incidentId: string): void {
    if (!this.running || this.emergencySends.has(incidentId)) return
    this.emergencySends.add(incidentId)
    void this.deps.api.emergencyCalled(this.deps.token, incidentId).then(
      (medical) => {
        if (!this.running) return
        this.confirmMedical(incidentId, medical)
        this.set({ emergencyNotRecorded: without(this.snap.emergencyNotRecorded, incidentId) })
      },
      (e: unknown) => {
        // The phone call is not affected; the page says the press was not recorded. A 401 is left to the next poll.
        if (!this.running || (isSafetyApiError(e) && e.kind === 'aborted')) return
        this.set({ emergencyNotRecorded: { ...this.snap.emergencyNotRecorded, [incidentId]: true } })
      },
    ).finally(() => { this.emergencySends.delete(incidentId) })
  }

  private async medicalAction(incidentId: string, kind: MedicalActionKind, send: (signal: AbortSignal) => Promise<MedicalView>): Promise<void> {
    if (!this.running || this.medicalSends.has(incidentId)) return
    const ctrl = new AbortController()
    this.medicalSends.set(incidentId, ctrl)
    this.medicalRechecks.delete(incidentId)
    this.setMedical(incidentId, { sending: kind })
    try {
      const medical = await send(ctrl.signal)
      if (!this.running) return
      this.confirmMedical(incidentId, medical)
      this.set({
        medicalActions: without(this.snap.medicalActions, incidentId),
        announcement: this.announce(kind === 'request' ? MEDICAL_VI.announce.requested : MEDICAL_VI.announce.cancelled),
      })
    } catch (e) {
      if (!this.running || (isSafetyApiError(e) && e.kind === 'aborted')) return
      if (isSafetyApiError(e) && e.kind === 'unauthorized') { this.signOut(); return }
      if (isUnconfirmed(e)) {
        this.seq += 1
        this.medicalRechecks.set(incidentId, this.seq)
        this.setMedical(incidentId, { unconfirmed: kind })
      } else {
        this.setMedical(incidentId, { error: medicalErrorOf(e) })
      }
      // Whatever happened, show the server's current state next.
      this.refresh()
    } finally {
      if (this.medicalSends.get(incidentId) === ctrl) this.medicalSends.delete(incidentId)
    }
  }

  /** A hospital view returned by an action: newer than any poll in flight. */
  private confirmMedical(incidentId: string, medical: MedicalView): void {
    this.seq += 1
    this.confirmedMedical.set(incidentId, { seq: this.seq, medical })
    this.set({ incidents: this.snap.incidents.map((i) => (i.incidentId === incidentId ? { ...i, medical } : i)) })
  }

  private async tick(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    if (!this.running || !this.visible || this.poll) return
    const ctrl = new AbortController()
    this.poll = ctrl
    const startedSeq = this.seq
    try {
      const list = await this.deps.api.watching(this.deps.token, ctrl.signal)
      if (this.running && !ctrl.signal.aborted) this.applyPoll(list, startedSeq)
    } catch (e) {
      if (this.running && !ctrl.signal.aborted) {
        if (isSafetyApiError(e) && e.kind === 'unauthorized') this.signOut()
        else if (!(isSafetyApiError(e) && e.kind === 'aborted')) this.markStale()
      }
    } finally {
      if (this.poll === ctrl) this.poll = null
      this.schedule()
    }
  }

  private schedule(): void {
    if (!this.running || !this.visible || this.timer !== undefined) return
    this.timer = setTimeout(() => { void this.tick() }, this.deps.intervalMs ?? POLL_INTERVAL_MS)
  }

  /** The poll's view of one incident, with results confirmed after the poll left laid over it (null: drop it). */
  private overlay(i: WatchedIncident, startedSeq: number): WatchedIncident | null {
    let next = i
    const c = this.confirmed.get(i.incidentId)
    if (c && c.seq > startedSeq) {
      // This poll left before the answer was confirmed: the answer is newer.
      if (c.status === 'CLOSED') return null
      next = { ...next, status: c.status ?? next.status, myResponse: c.myResponse ?? next.myResponse }
    } else if (c) {
      this.confirmed.delete(i.incidentId)
    }
    const m = this.confirmedMedical.get(i.incidentId)
    if (m && m.seq > startedSeq) next = { ...next, medical: m.medical }
    else if (m) this.confirmedMedical.delete(i.incidentId)
    return next
  }

  private applyPoll(list: readonly WatchedIncident[], startedSeq: number): void {
    const now = this.deps.now()
    const open: WatchedIncident[] = []
    const closedNow: WatchedIncident[] = []
    for (const raw of list) {
      const i = this.overlay(raw, startedSeq)
      if (i === null) continue
      if (i.status === 'CLOSED') closedNow.push(i)
      else open.push(i)
    }
    const openIds = new Set(open.map((i) => i.incidentId))
    const closedIds = new Set(closedNow.map((i) => i.incidentId))
    const wasOpen = new Set(this.snap.incidents.map((i) => i.incidentId))

    // An alert seen open again is never hidden, even if its closed card was dismissed before.
    for (const id of openIds) {
      if (this.dismissed.delete(id)) this.deps.dismissed?.save([...this.dismissed])
    }
    const fresh = open.filter((i) => !this.seen.has(i.incidentId))
    for (const i of [...open, ...closedNow]) this.seen.add(i.incidentId)

    const answers = this.settleRechecks(list, startedSeq, openIds)
    const medicalActions = Object.fromEntries(Object.entries(this.snap.medicalActions).filter(([id]) => openIds.has(id)))

    // Closed cards: update those already shown with the server's data, add new ones, drop any that reopened.
    const byId = new Map(closedNow.map((i) => [i.incidentId, i]))
    const kept = this.snap.closed
      .filter((c) => !openIds.has(c.incident.incidentId))
      .map((c) => {
        const server = byId.get(c.incident.incidentId)
        return server ? { ...c, incident: { ...server, myResponse: server.myResponse ?? c.incident.myResponse }, closedAt: instantMs(server.closedAt) ?? c.closedAt } : c
      })
    const shown = new Set(kept.map((c) => c.incident.incidentId))
    const added: ClosedCard[] = []
    const announcedClosed: WatchedIncident[] = []
    for (const i of closedNow) {
      if (shown.has(i.incidentId) || this.dismissed.has(i.incidentId)) continue
      const closedAt = instantMs(i.closedAt)
      const sawOpen = wasOpen.has(i.incidentId)
      // Closed before this page saw it open, and long ago: not news.
      if (!sawOpen && closedAt !== null && now - closedAt > RECENTLY_CLOSED_MS) continue
      added.push({ incident: i, closedAt: closedAt ?? now, byMe: false, cancelledHospital: false })
      if (sawOpen) announcedClosed.push(i)
    }
    // Open before, now neither open nor closed in the list (older backend, or past 30 minutes): closed, reason unknown.
    const gone = this.snap.incidents.filter((i) => !openIds.has(i.incidentId) && !closedIds.has(i.incidentId))
    for (const i of gone) {
      if (shown.has(i.incidentId) || this.dismissed.has(i.incidentId)) continue
      added.push({ incident: i, closedAt: now, byMe: false, cancelledHospital: false })
      announcedClosed.push(i)
    }
    const closed = [...added, ...kept].sort((a, b) => b.closedAt - a.closedAt)

    const wasStale = this.snap.stale
    const texts: string[] = []
    if (fresh.length > 0) texts.push(...fresh.map((i) => VI.announce.newAlert(displayName(i), reasonText(i))))
    if (announcedClosed.length > 0) texts.push(...announcedClosed.map((i) => VI.announce.closed(displayName(i))))
    // The backend newly asks for 115 on an alert this page already showed: read it out.
    const before = new Map(this.snap.incidents.map((i) => [i.incidentId, i]))
    for (const i of open) {
      const prompt = i.medical ? prompt115Text(i.medical, displayName(i)) : null
      if (prompt !== null && before.has(i.incidentId) && before.get(i.incidentId)?.medical?.prompt115 !== true) {
        texts.push(MEDICAL_VI.announce.prompt115(displayName(i), prompt))
      }
    }
    if (texts.length === 0 && wasStale) texts.push(VI.announce.back)
    this.set({
      incidents: newestFirst(open),
      closed,
      answers,
      medicalActions: this.settleMedicalRechecks(medicalActions, startedSeq),
      lastCheckedAt: now,
      stale: false,
      ...(texts.length > 0 ? { announcement: this.announce(texts.join(' ')) } : {}),
    })
  }

  /** Answer states for the open incidents; an unconfirmed answer is settled by a poll that left after it. */
  private settleRechecks(list: readonly WatchedIncident[], startedSeq: number, openIds: ReadonlySet<string>): Record<string, AnswerState> {
    const answers: Record<string, AnswerState> = Object.fromEntries(Object.entries(this.snap.answers).filter(([id]) => openIds.has(id)))
    for (const [id, r] of this.answerRechecks) {
      if (r.seq > startedSeq) continue
      this.answerRechecks.delete(id)
      if (!openIds.has(id)) continue
      const server = list.find((i) => i.incidentId === id)
      // The server has it: it was saved. It does not: it was not (and can be sent again).
      answers[id] = server?.myResponse === r.answer ? {} : { failed: r.answer }
    }
    return answers
  }

  private settleMedicalRechecks(actions: Record<string, MedicalActionState>, startedSeq: number): Record<string, MedicalActionState> {
    const next = { ...actions }
    for (const [id, seq] of this.medicalRechecks) {
      if (seq > startedSeq) continue
      this.medicalRechecks.delete(id)
      if (next[id]?.unconfirmed) next[id] = { rechecked: true }
    }
    return next
  }

  /** Moves incidents to closed cards (once each) and says so once. */
  private close(list: readonly WatchedIncident[], how: { byMe: boolean; cancelledHospital: boolean }): void {
    const already = new Set(this.snap.closed.map((c) => c.incident.incidentId))
    const add = list.filter((i) => !already.has(i.incidentId)).map((incident) => ({ incident, closedAt: this.deps.now(), ...how }))
    const ids = new Set(list.map((i) => i.incidentId))
    this.set({
      incidents: this.snap.incidents.filter((i) => !ids.has(i.incidentId)),
      closed: [...add, ...this.snap.closed],
      ...(add.length > 0 ? { announcement: this.announce(add.map((c) => VI.announce.closed(displayName(c.incident))).join(' ')) } : {}),
    })
  }

  private markStale(): void {
    if (this.snap.stale) return
    this.set({ stale: true, announcement: this.announce(VI.announce.stale) })
  }

  private signOut(): void {
    if (this.unauthorized) return
    this.unauthorized = true
    this.stop()
    this.deps.onUnauthorized()
  }

  private setAnswer(id: string, a: AnswerState | null): void {
    this.set({ answers: a ? { ...this.snap.answers, [id]: a } : without(this.snap.answers, id) })
  }

  private setMedical(id: string, a: MedicalActionState | null): void {
    this.set({ medicalActions: a ? { ...this.snap.medicalActions, [id]: a } : without(this.snap.medicalActions, id) })
  }

  private announce(text: string): { id: number; text: string } {
    this.announceId += 1
    return { id: this.announceId, text }
  }

  private set(patch: Partial<WatchSnapshot>): void {
    this.snap = { ...this.snap, ...patch }
    for (const fn of this.listeners) fn()
  }
}

/** A refused or failed hospital action, sorted for the page (409 codes and `errors.reason` read as text there). */
export function medicalErrorOf(e: unknown): MedicalActionError {
  if (!isSafetyApiError(e)) return { kind: 'failed' }
  if (e.kind === 'conflict') {
    if (e.errorCode === HOSPITAL_SHARING_NOT_CONSENTED) return { kind: 'notConsented' }
    if (e.errorCode === HOSPITAL_REQUEST_NOT_ALLOWED) {
      return { kind: 'notAllowed', reason: oneOf(e.reason, CANNOT_REQUEST_REASONS) }
    }
    return { kind: 'rejected' }
  }
  if (e.kind === 'notFound') return { kind: 'notFound' }
  if (e.kind === 'badRequest') return { kind: 'rejected' }
  return { kind: 'failed' }
}
