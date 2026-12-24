import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { toCaseSummary } from '@/features/individual/safety/hospital/hospitalApi'
import {
  actionsFor, distanceText, durationText, needsAttention, sortCases, stateText, telLink, waitedText, withdrawReasonError,
} from '@/features/individual/safety/hospital/hospitalRules'
import { HOSPITAL_VI } from '@/features/individual/safety/hospital/hospitalText'
import type { HospitalCaseSummary } from '@/features/individual/safety/hospital/hospitalTypes'
import { summaryJson } from './hospitalFixtures'

const c = (over: Record<string, unknown> = {}): HospitalCaseSummary => toCaseSummary(summaryJson(over))!

test('actions per state, none for an unknown state', () => {
  expect(actionsFor('OPEN')).toEqual(['accept', 'decline'])
  expect(actionsFor('ACCEPTED')).toEqual(['dispatch', 'arrived', 'withdraw'])
  expect(actionsFor('DISPATCHED')).toEqual(['arrived', 'withdraw'])
  expect(actionsFor('ARRIVED')).toEqual(['close'])
  for (const s of ['CLOSED', 'CANCELLED', 'WITHDRAWN', null] as const) expect(actionsFor(s)).toEqual([])
})

test('an unknown state reads neutrally and asks for attention, never as done', () => {
  const unknown = c({ state: 'SOMETHING_NEW' })
  expect(stateText(unknown)).toBe('Trạng thái chưa rõ')
  expect(needsAttention(unknown)).toBe(true)
})

test('distance: "Chưa rõ khoảng cách" when unknown', () => {
  expect(distanceText(null)).toBe('Chưa rõ khoảng cách')
  expect(distanceText(6)).toBe('Cách nhà khoảng 6 km')
})

test('durations and waiting time on the server clock', () => {
  expect(durationText(-5_000)).toBe('0 giây')
  expect(durationText(45_000)).toBe('45 giây')
  expect(durationText(12 * 60_000 + 59_000)).toBe('12 phút')
  expect(durationText(65 * 60_000)).toBe('1 giờ 5 phút')
  expect(durationText(2 * 24 * 60 * 60_000)).toBe('2 ngày')
  expect(waitedText(c({ requestedAt: '2026-12-23T14:38:05Z' }), Date.parse('2026-12-23T14:40:05Z'))).toBe('Đã chờ 2 phút')
  expect(waitedText(c({ requestedAt: null }), 0)).toBeNull()
})

test('open list: flagged first, then longest waiting; mine: attention, then not yet sent; closed: newest first', () => {
  const open = sortCases('open', [
    c({ caseId: 'new', requestedAt: '2026-12-23T14:39:00Z' }),
    c({ caseId: 'old', requestedAt: '2026-12-23T14:30:00Z' }),
    c({ caseId: 'p115', requestedAt: '2026-12-23T14:39:30Z', prompt115: true }),
  ])
  expect(open.map((x) => x.caseId)).toEqual(['p115', 'old', 'new'])
  const mine = sortCases('mine', [
    c({ caseId: 'there', state: 'ARRIVED' }),
    c({ caseId: 'going', state: 'DISPATCHED' }),
    c({ caseId: 'taken', state: 'ACCEPTED' }),
    c({ caseId: 'late', state: 'ACCEPTED', dispatchOverdue: true }),
  ])
  expect(mine.map((x) => x.caseId)).toEqual(['late', 'taken', 'going', 'there'])
  const closed = sortCases('closed', [
    c({ caseId: 'a', state: 'CLOSED', closedAt: '2026-12-23T10:00:00Z' }),
    c({ caseId: 'b', state: 'CLOSED', closedAt: '2026-12-23T12:00:00Z' }),
  ])
  expect(closed.map((x) => x.caseId)).toEqual(['b', 'a'])
})

test('tel links keep digits and a leading +', () => {
  expect(telLink('+84 901 234 567')).toBe('tel:+84901234567')
  expect(telLink('0912.000.111')).toBe('tel:0912000111')
  expect(telLink('không có')).toBeNull()
})

test('a withdraw reason is required and at most 200 characters', () => {
  expect(withdrawReasonError('   ')).toBe('Hãy ghi lý do rút khỏi ca.')
  expect(withdrawReasonError('x'.repeat(201))).toBe('Lý do dài tối đa 200 ký tự.')
  expect(withdrawReasonError(' xe hỏng ')).toBeNull()
})

describe('hospital texts', () => {
  const file = readFileSync(join(process.cwd(), 'src/features/individual/safety/hospital/hospitalText.ts'), 'utf8')
  test('never say "bệnh nhân" (the person is not a patient before the hospital takes the case)', () => {
    expect(file.normalize('NFC').toLowerCase()).not.toContain('bệnh nhân')
    expect(JSON.stringify(HOSPITAL_VI).toLowerCase()).not.toContain('bệnh nhân')
  })
  test('no emoji', () => {
    expect(/\p{Extended_Pictographic}/u.test(file)).toBe(false)
  })
  test('plan 7.3 wording', () => {
    expect(HOSPITAL_VI.keepOpen).toBe('Giữ trang này mở để nhận ca. Khi đóng trang, bệnh viện không nhận được ca mới.')
    expect(HOSPITAL_VI.notices.alreadyAccepted).toBe('Bệnh viện khác đã nhận ca này.')
    expect(HOSPITAL_VI.detail.closedNoIdentity).toBe('Ca đã đóng. Thông tin cá nhân không còn hiển thị.')
    expect(Object.values(HOSPITAL_VI.sections.name)).toEqual(['Chờ nhận', 'Đang xử lý', 'Đã xong'])
    expect(Object.values(HOSPITAL_VI.disposition)).toEqual(['Đã xử lý tại chỗ', 'Đã chuyển viện', 'Không cần can thiệp'])
  })
})
