import { vi } from 'vitest'
import { fetchGovernmentSummary, summaryPath, toGovernmentSummary } from '@/features/individual/safety/government/governmentApi'
import { createCareApi } from '@/features/individual/safety/shared/careApi'
import { CareApiError } from '@/features/individual/safety/shared/http'
import { bigArea, computedDay, hiddenArea, json, smallArea, summary } from './governmentFixtures'

const isBad = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e instanceof CareApiError && e.kind === 'badResponse'
  }
  return false
}

describe('request', () => {
  test('default range: no parameter at all', () => {
    expect(summaryPath(null)).toBe('/care/government/summary')
  })
  test('a range: exactly from and to', () => {
    const url = new URL(summaryPath({ from: '2026-12-01', to: '2026-12-22' }), 'http://x')
    expect(url.pathname).toBe('/care/government/summary')
    expect([...url.searchParams.keys()]).toEqual(['from', 'to'])
    expect(url.searchParams.get('from')).toBe('2026-12-01')
    expect(url.searchParams.get('to')).toBe('2026-12-22')
  })
  test('GET with the bearer token, no body', async () => {
    const f = vi.fn(async () => json(summary()))
    await fetchGovernmentSummary(createCareApi('/api', f), 'tok', null)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/care/government/summary')
    expect(init.method).toBe('GET')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(init.body).toBeUndefined()
  })
})

describe('toGovernmentSummary', () => {
  test('reads a full answer as sent', () => {
    const s = toGovernmentSummary(summary({ synthetic: true }))
    expect(s).toMatchObject({ from: '2026-12-09', to: '2026-12-22', dataThrough: '2026-12-22', suppressedBelow: 5, minEnrolledPerArea: 20, synthetic: true })
    expect(s.areas.map((a) => a.hidden)).toEqual([false, false, true])
    const big = s.areas[0]!
    if (big.hidden) throw new Error('expected shown')
    expect(big.days[0]).toEqual({ ...computedDay('2026-12-21', { alerted: 1234 }) })
    expect(big.totals.alerted).toEqual({ value: 1246, atLeast: false })
  })

  test('a hidden area keeps no figures, even if the backend sent some', () => {
    const leaky = { ...bigArea(), hidden: true, hiddenReason: 'FEW_ENROLLED' }
    const s = toGovernmentSummary(summary({ areas: [leaky] }))
    expect(s.areas[0]).toEqual({ areaId: 'a-big', areaName: '[Giả lập] Khu vực Lớn', hidden: true, hiddenReason: 'FEW_ENROLLED' })
  })

  test('an unknown hidden reason reads as null', () => {
    const s = toGovernmentSummary(summary({ areas: [{ ...hiddenArea(), hiddenReason: 'SOMETHING_NEW' }] }))
    expect(s.areas[0]).toMatchObject({ hidden: true, hiddenReason: null })
  })

  test('no areas is a valid answer', () => {
    expect(toGovernmentSummary(summary({ areas: [] })).areas).toEqual([])
  })

  const withDay = (patch: Record<string, unknown>) => summary({ areas: [{ ...smallArea(), days: [computedDay('2026-12-21', patch)] }] })
  const withoutKey = (key: string) => {
    const d: Record<string, unknown> = computedDay('2026-12-21')
    delete d[key]
    return summary({ areas: [{ ...smallArea(), days: [d] }] })
  }

  test.each([
    ['not an object', null],
    ['no areas', summary({ areas: undefined })],
    ['no organization', summary({ organization: null })],
    ['a bad day key', summary({ from: '2026-13-01' })],
    ['from after to', summary({ from: '2026-12-23', to: '2026-12-22' })],
    ['no dataThrough', summary({ dataThrough: null })],
    ['synthetic missing', summary({ synthetic: undefined })],
    ['synthetic as a string', summary({ synthetic: 'false' })],
    ['suppressedBelow missing', summary({ suppressedBelow: null })],
    ['a shown area without totals', summary({ areas: [{ ...bigArea(), totals: null }] })],
    ['a shown area without days', summary({ areas: [{ ...bigArea(), days: null }] })],
    ['a total without atLeast', summary({ areas: [{ ...bigArea(), totals: { ...bigArea().totals, needHelp: { value: 3 } } }] })],
    ['a total as a string', summary({ areas: [{ ...bigArea(), totals: { ...bigArea().totals, alerted: { value: '40', atLeast: false } } }] })],
    ['a count as a string', withDay({ alerted: '12' })],
    ['a negative count', withDay({ needHelp: -1 })],
    ['a fractional count', withDay({ unreachable: 1.5 })],
    ['a cell key missing (not null)', withoutKey('needHelp')],
    ['the median key missing', withoutKey('medianMinutesToFirstResponder')],
    ['computed missing', withDay({ computed: undefined })],
    ['an area without a name', summary({ areas: [{ ...bigArea(), areaName: '' }] })],
    ['hidden missing', summary({ areas: [{ ...bigArea(), hidden: undefined }] })],
  ])('malformed (%s) is badResponse, never zeros', (_name, body) => {
    expect(isBad(() => toGovernmentSummary(JSON.parse(JSON.stringify(body)) as unknown))).toBe(true)
  })
})
