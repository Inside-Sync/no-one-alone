import type { HelperEntry, MedicalView, WatchedIncident } from '@/features/individual/safety/types'
import { incident } from '../fixtures'

/** A hospital block with nothing sent yet; `over` sets the state under test. */
export const medical = (over: Partial<MedicalView> = {}): MedicalView => ({
  status: 'NONE',
  canRequestHospital: false,
  cannotRequestReason: null,
  cannotRequestReasonRaw: null,
  canCancel: false,
  requestsLeft: 3,
  noHospitalReason: null,
  requestedAt: null,
  hospital: null,
  acceptedAt: null,
  dispatchedAt: null,
  arrivedAt: null,
  prompt115: false,
  prompt115Reason: null,
  emergencyCalledAt: null,
  ...over,
})

export const helper = (over: Partial<HelperEntry> = {}): HelperEntry => ({
  displayName: 'Chị Hoa', response: 'NONE', respondedAt: null, isMe: false, ...over,
})

/** A phase-2 incident: helpers list and hospital block present. */
export const phase2 = (over: Partial<WatchedIncident> = {}): WatchedIncident =>
  incident({ helpers: [helper({ isMe: true, displayName: 'Tôi' })], medical: medical(), areaName: '[Giả lập] Quận 1', ...over })
