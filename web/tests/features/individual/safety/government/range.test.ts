import { addDays, dayText, daysInRange, isDayKey, rangeProblem, vietnamDay, vietnamYesterday } from '@/features/individual/safety/government/range'

describe('days in Vietnam, not in the browser zone', () => {
  test('00:30 on the 23rd in Vietnam (17:30 UTC on the 22nd): today is the 23rd, yesterday the 22nd', () => {
    const t = Date.parse('2026-12-22T17:30:00Z')
    expect(vietnamDay(t)).toBe('2026-12-23')
    expect(vietnamYesterday(t)).toBe('2026-12-22')
  })
  test('23:30 on the 22nd in Vietnam (16:30 UTC): yesterday is the 21st', () => {
    expect(vietnamYesterday(Date.parse('2026-12-22T16:30:00Z'))).toBe('2026-12-21')
  })
  test('new year and month ends', () => {
    expect(vietnamYesterday(Date.parse('2027-01-01T03:00:00Z'))).toBe('2026-12-31')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2026-12-22', -13)).toBe('2026-12-09')
  })
})

test('isDayKey: real calendar days only', () => {
  expect(isDayKey('2026-12-22')).toBe(true)
  expect(isDayKey('2026-02-30')).toBe(false)
  expect(isDayKey('2026-12-2')).toBe(false)
  expect(isDayKey('')).toBe(false)
  expect(isDayKey(20261222)).toBe(false)
})

test('daysInRange counts both ends', () => {
  expect(daysInRange('2026-12-22', '2026-12-22')).toBe(1)
  expect(daysInRange('2026-12-09', '2026-12-22')).toBe(14)
  expect(daysInRange('2026-11-22', '2026-12-22')).toBe(31)
})

describe('rangeProblem', () => {
  const latest = '2026-12-22'
  test.each([
    ['', '2026-12-22', 'missing'],
    ['2026-12-01', '', 'missing'],
    ['2026-12-10', '2026-12-09', 'order'],
    ['2026-12-10', '2026-12-23', 'tooLate'],
    ['2026-11-21', '2026-12-22', 'tooLong'],
  ])('%s .. %s -> %s', (from, to, problem) => {
    expect(rangeProblem(from, to, latest)).toBe(problem)
  })
  test('31 days ending on the latest day is fine; one day is fine', () => {
    expect(rangeProblem('2026-11-22', '2026-12-22', latest)).toBeNull()
    expect(rangeProblem('2026-12-22', '2026-12-22', latest)).toBeNull()
  })
})

test('dayText reads the key itself', () => {
  expect(dayText('2026-12-09')).toBe('09/12/2026')
})
