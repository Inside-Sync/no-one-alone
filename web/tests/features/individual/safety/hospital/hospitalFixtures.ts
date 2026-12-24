/** Backend-shaped JSON for the hospital endpoints (plan 4.3), as the fake backend in these tests sends it. */

export const SERVER_TIME = '2026-12-23T14:40:05Z'

/** A `HospitalCaseSummaryDto` body: a waiting case by default. */
export const summaryJson = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  caseId: 'case-1',
  state: 'OPEN',
  areaName: '[Giả lập] Phường Bến Nghé',
  approxDistanceKm: 6,
  triggerKind: 'HEART_RATE_HIGH',
  outcome: 'RED_FLAG',
  ageBand: '70_79',
  requestedAt: '2026-12-23T14:38:05Z',
  helperOnScene: false,
  prompt115: false,
  emergencyCalled: false,
  acceptedAt: null,
  dispatchedAt: null,
  arrivedAt: null,
  closedAt: null,
  dispatchOverdue: false,
  wearerSaysOk: false,
  cancelledByFamily: false,
  disposition: null,
  ...over,
})

export const listJson = (cases: unknown[], serverTime: string = SERVER_TIME) => ({
  organization: { id: 'h1', name: '[Giả lập] Bệnh viện Thử' },
  serverTime,
  cases,
})

export const WEARER = { displayName: 'Bà Nguyễn Thị Lan', phone: '+84 901 234 567' }
export const PLACE = {
  addressLine: '12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
  areaName: '[Giả lập] Phường Bến Nghé',
  home: { lat: 10.7769, lng: 106.7009 },
  lastLocation: { lat: 10.7771, lng: 106.7012, accuracyM: 30, capturedAt: '2026-12-23T14:37:05Z' },
}
export const HELPER = { displayName: 'Anh Minh', phone: '0912 000 111' }

/** A `HospitalCaseDetailDto` body. With `identityVisible: false` the identity is still sent unless removed: tests use that to check the web ignores it. */
export const detailJson = (caseOver: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => ({
  case: summaryJson({ state: 'ACCEPTED', acceptedAt: '2026-12-23T14:39:05Z', ...caseOver }),
  identityVisible: true,
  wearer: WEARER,
  place: PLACE,
  helpersOnScene: [HELPER],
  familyCancelReason: null,
  ...over,
})

export const errorJson = (status: number, errorCode: string | null) => ({
  success: false, message: 'x', errorCode, status, path: '/api/care/hospital/cases', timestamp: SERVER_TIME, errors: null,
})

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
export const noContent = () => new Response(null, { status: 204 })
