/** Fake `GET /care/government/summary` bodies (plan section 4.4), as the backend sends them. */

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
export const errorDto = (status: number, errorCode: string | null) =>
  json({ success: false, message: 'x', errorCode, status, path: '/api/care/government/summary', timestamp: '2026-12-23T00:00:00Z', errors: null }, status)

export const computedDay = (date: string, cells: Record<string, unknown> = {}) => ({
  date,
  computed: true,
  alerted: 12,
  needHelp: 7,
  unreachable: 5,
  hospitalRequested: 6,
  hospitalAccepted: 5,
  medianMinutesToFirstResponder: 4.5,
  ...cells,
})

export const pendingDay = (date: string) => ({
  date,
  computed: false,
  alerted: null,
  needHelp: null,
  unreachable: null,
  hospitalRequested: null,
  hospitalAccepted: null,
  medianMinutesToFirstResponder: null,
})

export const total = (value: number, atLeast = false) => ({ value, atLeast })

/** A big area: every cell shown, totals as the backend would send them. */
export const bigArea = () => ({
  areaId: 'a-big',
  areaName: '[Giả lập] Khu vực Lớn',
  hidden: false,
  hiddenReason: null,
  days: [computedDay('2026-12-21', { alerted: 1234 }), computedDay('2026-12-22', { needHelp: 0, unreachable: 12 })],
  totals: {
    alerted: total(1246),
    needHelp: total(7),
    unreachable: total(17),
    hospitalRequested: total(12),
    hospitalAccepted: total(10),
  },
})

/** A small area: hidden cells ("Đã ẩn") and a day not computed ("—"); totals with `atLeast`. */
export const smallArea = () => ({
  areaId: 'a-small',
  areaName: '[Giả lập] Khu vực Nhỏ',
  hidden: false,
  hiddenReason: null,
  days: [
    computedDay('2026-12-21', { alerted: null, needHelp: null, unreachable: null, hospitalRequested: 0, hospitalAccepted: 0, medianMinutesToFirstResponder: null }),
    pendingDay('2026-12-22'),
  ],
  totals: {
    alerted: total(0, true),
    needHelp: total(0, true),
    unreachable: total(0, true),
    hospitalRequested: total(0, true),
    hospitalAccepted: total(0, true),
  },
})

/** An area with fewer than 20 people enrolled: no figures. */
export const hiddenArea = () => ({
  areaId: 'a-hidden',
  areaName: '[Giả lập] Khu vực Ẩn',
  hidden: true,
  hiddenReason: 'FEW_ENROLLED',
  days: [],
  totals: null,
})

export const summary = (patch: Record<string, unknown> = {}) => ({
  organization: { id: 'g1', name: '[Giả lập] Sở Y tế Thử' },
  from: '2026-12-09',
  to: '2026-12-22',
  dataThrough: '2026-12-22',
  suppressedBelow: 5,
  minEnrolledPerArea: 20,
  synthetic: false,
  areas: [bigArea(), smallArea(), hiddenArea()],
  ...patch,
})
