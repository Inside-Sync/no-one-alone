import type { WatchedIncident } from '@/features/individual/safety/types'

/** A RED_FLAG alert with an address, home and a last position (times are fixed instants). */
export const incident = (over: Partial<WatchedIncident> = {}): WatchedIncident => ({
  incidentId: 'inc-1',
  wearerUserId: 'user-1',
  wearerDisplayName: 'Bà Lan',
  status: 'ALERTED',
  outcome: 'RED_FLAG',
  triggerKind: 'HEART_RATE_HIGH',
  detectedAt: '2026-12-23T14:30:00Z',
  alertedAt: '2026-12-23T14:32:00Z',
  acknowledgedAt: null,
  myResponse: 'NONE',
  address: '12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
  homeLat: 10.7769,
  homeLng: 106.7009,
  lastLocation: { lat: 10.7771, lng: 106.7012, accuracyM: 18.4, capturedAt: '2026-12-23T14:31:00Z' },
  // Phase-2 fields as an older backend leaves them (no helpers, no hospital block).
  wearerPhone: null,
  areaName: null,
  onSceneAt: null,
  closedAt: null,
  closeReason: null,
  wearerSaysOkAt: null,
  canResolve: true,
  helpers: null,
  medical: null,
  ...over,
})

export const noPlace = (over: Partial<WatchedIncident> = {}): WatchedIncident =>
  incident({ address: null, homeLat: null, homeLng: null, lastLocation: null, ...over })

/** 2026-12-23T14:40:05Z */
export const NOW = Date.parse('2026-12-23T14:40:05Z')
