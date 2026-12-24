import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { CaseDetail } from '@/features/individual/safety/hospital/CaseDetail'
import { toCaseDetail } from '@/features/individual/safety/hospital/hospitalApi'
import { createVietMap } from '@/features/individual/safety/map/vietMapView'
import { detailJson } from './hospitalFixtures'

/** The hospital case detail shows the street map only with a visible identity (Leaflet view replaced). */
const view = vi.hoisted(() => ({ update: vi.fn(), destroy: vi.fn() }))
vi.mock('@/features/individual/safety/map/vietMapView', () => ({
  createVietMap: vi.fn(async () => ({ update: view.update, retryTiles: vi.fn(), destroy: view.destroy })),
}))

beforeEach(() => {
  vi.mocked(createVietMap).mockClear()
  view.update.mockClear()
  view.destroy.mockClear()
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', 'test-key')
})
afterEach(() => { vi.unstubAllEnvs() })

function renderDetail(detail: ReturnType<typeof toCaseDetail>) {
  return render(
    <CaseDetail
      summary={detail.case}
      detail={detail}
      gone={false}
      clockOffsetMs={0}
      pending={null}
      listsFailing={false}
      pollDetail={() => Promise.resolve()}
      onPollError={() => {}}
      onAction={() => {}}
      onBack={() => {}}
    />,
  )
}

const MAP = { name: 'Bản đồ vị trí nhà và vị trí gần nhất' }

test('a taken case: home and the last position on the map, Google Maps links kept', async () => {
  renderDetail(toCaseDetail(detailJson()))
  expect(screen.getByRole('region', MAP)).toBeInTheDocument()
  await waitFor(() => expect(view.update).toHaveBeenCalledWith([
    { kind: 'home', lat: 10.7769, lng: 106.7009, accuracyM: null },
    { kind: 'last', lat: 10.7771, lng: 106.7012, accuracyM: 30 },
  ]))
  expect(screen.getByRole('link', { name: /Mở đường tới nhà trên Google Maps/ })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Mở vị trí gần nhất trên Google Maps/ })).toBeInTheDocument()
})

test('identity not visible (before taking, after closing): no map and no tile request, even if the backend leaks a place', async () => {
  for (const [caseOver, over] of [
    [{ state: 'OPEN', acceptedAt: null }, { identityVisible: false }],
    [{ state: 'CLOSED', closedAt: '2026-12-23T14:39:30Z' }, { identityVisible: false }],
  ] as const) {
    const { unmount } = renderDetail(toCaseDetail(detailJson(caseOver, over)))
    expect(screen.queryByRole('region', MAP)).toBeNull()
    unmount()
  }
  await Promise.resolve()
  expect(createVietMap).not.toHaveBeenCalled()
})

test('the map is destroyed when the detail closes', async () => {
  const { unmount } = renderDetail(toCaseDetail(detailJson()))
  await waitFor(() => expect(view.update).toHaveBeenCalled())
  unmount()
  expect(view.destroy).toHaveBeenCalledTimes(1)
})
