import { dayCell, numberText, totalCell } from '@/features/individual/safety/government/cells'
import { DAY_FIELDS, type AreaDay } from '@/features/individual/safety/government/governmentTypes'

const day = (patch: Partial<AreaDay> = {}): AreaDay => ({
  date: '2026-12-22',
  computed: true,
  alerted: 12,
  needHelp: 7,
  unreachable: 5,
  hospitalRequested: 0,
  hospitalAccepted: null,
  medianMinutesToFirstResponder: 7.25,
  ...patch,
})

describe('dayCell', () => {
  test('a number is the number (vi-VN grouping), 0 included', () => {
    expect(dayCell(day({ alerted: 1234 }), 'alerted')).toEqual({ kind: 'number', text: '1.234', spoken: null })
    expect(dayCell(day(), 'hospitalRequested')).toEqual({ kind: 'number', text: '0', spoken: null })
  })
  test('a median keeps its fraction, never rounded', () => {
    expect(dayCell(day(), 'medianMinutesToFirstResponder').text).toBe('7,25')
  })
  test('computed and null says hidden, never a number', () => {
    expect(dayCell(day(), 'hospitalAccepted')).toEqual({ kind: 'suppressed', text: 'Đã ẩn', spoken: null })
  })
  test('a hidden median never reads as "under 5 minutes"', () => {
    expect(dayCell(day({ medianMinutesToFirstResponder: null }), 'medianMinutesToFirstResponder'))
      .toEqual({ kind: 'suppressed', text: 'Không đủ ca', spoken: 'Không đủ số ca để hiện trung vị' })
  })
  test('not computed: "—" for every column, read out "Chưa có số liệu", even if a number slipped in', () => {
    const pending = day({ computed: false, alerted: 3 })
    for (const f of DAY_FIELDS) {
      expect(dayCell(pending, f)).toEqual({ kind: 'notComputed', text: '—', spoken: 'Chưa có số liệu' })
    }
  })
  test('a hidden cell and a day not computed never look or sound the same', () => {
    const hidden = dayCell(day(), 'hospitalAccepted')
    const pending = dayCell(day({ computed: false }), 'hospitalAccepted')
    expect(hidden.text).not.toBe(pending.text)
    expect(hidden.spoken).not.toBe(pending.spoken)
  })
})

describe('totalCell', () => {
  test('exact total: the number', () => {
    expect(totalCell({ value: 40, atLeast: false })).toEqual({ kind: 'number', text: '40', spoken: null })
  })
  test('atLeast: "ít nhất N"', () => {
    expect(totalCell({ value: 1234, atLeast: true }).text).toBe('ít nhất 1.234')
    expect(totalCell({ value: 0, atLeast: true }).text).toBe('ít nhất 0')
  })
})

test('numberText', () => {
  expect(numberText(0)).toBe('0')
  expect(numberText(12345)).toBe('12.345')
})
