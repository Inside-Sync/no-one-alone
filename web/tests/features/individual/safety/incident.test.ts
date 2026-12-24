import {
  answersFor, elapsedText, EMERGENCY_TEL, isObserver, mapsLink, placeOf, reasonText, stepsOf,
} from '@/features/individual/safety/incident'
import { incident, noPlace } from './fixtures'

test('reason text per outcome, neutral when unknown', () => {
  expect(reasonText({ outcome: 'RED_FLAG' })).toBe('Báo có dấu hiệu nguy hiểm trong cuộc gọi')
  expect(reasonText({ outcome: 'HELP_REQUESTED' })).toBe('Người đeo báo cần giúp')
  expect(reasonText({ outcome: 'NO_ANSWER' })).toBe('Không nghe máy')
  expect(reasonText({ outcome: 'UNDETERMINED' })).toBe('Cuộc gọi chưa xác nhận được là ổn')
  expect(reasonText({ outcome: 'UNREACHABLE' })).toBe('Không gọi được tới điện thoại')
  expect(reasonText({ outcome: null })).toBe('Vòng sức khỏe được báo sau một cảnh báo nhịp tim')
})

test('no reason names a particular warning sign and none calls the wearer a patient', () => {
  for (const o of ['RED_FLAG', 'HELP_REQUESTED', 'NO_ANSWER', 'UNDETERMINED', 'UNREACHABLE', null] as const) {
    expect(reasonText({ outcome: o })).not.toMatch(/đau ngực|khó thở|bệnh nhân/)
  }
})

test('answers per state', () => {
  expect(answersFor({ status: 'ALERTED', myResponse: 'NONE' })).toEqual(['ON_MY_WAY', 'ARRIVED', 'CANNOT', 'RESOLVED'])
  expect(answersFor({ status: 'ALERTED', myResponse: null })).toEqual(['ON_MY_WAY', 'ARRIVED', 'CANNOT', 'RESOLVED'])
  expect(answersFor({ status: 'ACKNOWLEDGED', myResponse: 'ON_MY_WAY' })).toEqual(['ARRIVED', 'CANNOT', 'RESOLVED'])
  expect(answersFor({ status: 'ON_SCENE', myResponse: 'ARRIVED' })).toEqual(['RESOLVED'])
  expect(answersFor({ status: 'ACKNOWLEDGED', myResponse: 'CANNOT' })).toEqual(['ON_MY_WAY', 'RESOLVED'])
  expect(answersFor({ status: 'CLOSED', myResponse: 'NONE' })).toEqual([])
})

test('steps use only times the server sent', () => {
  const s = stepsOf(incident())
  expect(s.map((x) => x.id)).toEqual(['trigger', 'call', 'alerted', 'help'])
  expect(s[1].at).toBeNull()
  expect(s[1].detail).toBe('có dấu hiệu nguy hiểm')
  expect(s[3]).toMatchObject({ done: false, at: null })
  const ack = stepsOf(incident({ status: 'ACKNOWLEDGED', acknowledgedAt: '2026-12-23T14:35:00Z' }))
  expect(ack[3]).toMatchObject({ label: 'Có người đang tới', done: true })
  expect(ack[3].at).not.toBeNull()
  const bare = stepsOf(incident({ detectedAt: null, alertedAt: null, outcome: null }))
  expect(bare.map((x) => x.at)).toEqual([null, null, null, null])
  expect(stepsOf(incident(), true)[3]).toMatchObject({ label: 'Đã kiểm tra, mọi việc ổn', done: true })
})

test('place: last known position first, home next, nothing when not shared', () => {
  expect(placeOf(incident()).best).toEqual({ lat: 10.7771, lng: 106.7012 })
  expect(placeOf(incident({ lastLocation: null })).best).toEqual({ lat: 10.7769, lng: 106.7009 })
  expect(placeOf(noPlace())).toEqual({ address: null, home: null, last: null, best: null })
  expect(mapsLink({ lat: 1.5, lng: 2 })).toBe('https://www.google.com/maps/search/?api=1&query=1.5,2')
})

test('elapsed text in Vietnamese', () => {
  const t0 = 1_000_000
  expect(elapsedText(t0, t0 + 30_000)).toBe('vừa xong')
  expect(elapsedText(t0, t0 + 5 * 60_000)).toBe('5 phút trước')
  expect(elapsedText(t0, t0 + 65 * 60_000)).toBe('1 giờ 5 phút trước')
  expect(elapsedText(t0, t0 + 120 * 60_000)).toBe('2 giờ trước')
  expect(elapsedText(t0 + 60_000, t0)).toBe('vừa xong')
})

test('the emergency link calls 115', () => {
  expect(EMERGENCY_TEL).toBe('tel:115')
})

test('someone who was not alerted only looks on; an older backend without a helpers list does not make an observer', () => {
  const other = { displayName: 'Chị Hoa', response: 'NONE', respondedAt: null, isMe: false } as const
  expect(isObserver({ helpers: [other] })).toBe(true)
  expect(isObserver({ helpers: [] })).toBe(true)
  expect(isObserver({ helpers: [other, { ...other, isMe: true }] })).toBe(false)
  expect(isObserver({ helpers: null })).toBe(false)
})
