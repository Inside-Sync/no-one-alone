import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, vi } from 'vitest'
import type { MapPoint } from '@/features/individual/safety/map/mapPoints'
import { createVietMap, type VietMapCallbacks } from '@/features/individual/safety/map/vietMapView'
import { VietMap } from '@/features/individual/safety/map/VietMap'

/** The Leaflet view is replaced: these tests are about when a map exists and what the page shows around it. */
const view = vi.hoisted(() => ({
  created: [] as Array<{ callbacks: VietMapCallbacks; update: ReturnType<typeof vi.fn>; retryTiles: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }>,
  fail: false,
}))
vi.mock('@/features/individual/safety/map/vietMapView', () => ({
  createVietMap: vi.fn(async (_host: HTMLElement, callbacks: VietMapCallbacks) => {
    if (view.fail) throw new Error('chunk failed')
    const v = { callbacks, update: vi.fn(), retryTiles: vi.fn(), destroy: vi.fn() }
    view.created.push(v)
    return v
  }),
}))

const HOME: MapPoint = { kind: 'home', lat: 10.7769, lng: 106.7009, accuracyM: null }
const LAST: MapPoint = { kind: 'last', lat: 10.7771, lng: 106.7012, accuracyM: 18 }
const LABEL = 'Bản đồ vị trí của Bà Lan'

beforeEach(() => {
  vi.mocked(createVietMap).mockClear()
  view.created.length = 0
  view.fail = false
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', 'test-key')
})
afterEach(() => { vi.unstubAllEnvs() })

test('no key: no map area at all, and Leaflet is never loaded', async () => {
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', '')
  const { container } = render(<VietMap points={[HOME, LAST]} ariaLabel={LABEL} />)
  expect(container).toBeEmptyDOMElement()
  await act(async () => {})
  expect(createVietMap).not.toHaveBeenCalled()
})

test('the points go to the map; the legend names both kinds', async () => {
  render(<VietMap points={[HOME, LAST]} ariaLabel={LABEL} />)
  expect(screen.getByRole('region', { name: LABEL })).toBeInTheDocument()
  await waitFor(() => expect(view.created[0]?.update).toHaveBeenCalledWith([HOME, LAST]))
  expect(view.created[0].callbacks.labels.point).toEqual({ home: 'Nhà', last: 'Vị trí gần nhất' })
  const legend = screen.getByRole('list', { name: 'Chú thích bản đồ' })
  expect(legend).toHaveTextContent('Nhà')
  expect(legend).toHaveTextContent('Vị trí gần nhất')
  expect(screen.queryByRole('status')).toBeNull()
})

test('new positions on a poll go to the same map', async () => {
  const { rerender } = render(<VietMap points={[HOME, LAST]} ariaLabel={LABEL} />)
  await waitFor(() => expect(view.created[0]?.update).toHaveBeenCalled())
  const moved = { ...LAST, lat: 10.78 }
  rerender(<VietMap points={[HOME, moved]} ariaLabel={LABEL} />)
  expect(view.created[0].update).toHaveBeenLastCalledWith([HOME, moved])
  expect(view.created).toHaveLength(1)
})

test('a point outside Vietnam: no map (it could not show the point)', async () => {
  const { container } = render(<VietMap points={[HOME, { ...LAST, lat: -33.9, lng: 151.2 }]} ariaLabel={LABEL} />)
  expect(container).toBeEmptyDOMElement()
  await act(async () => {})
  expect(view.created).toHaveLength(0)
})

test('tiles fail: a short line and "Tải lại bản đồ", which reloads the tiles', async () => {
  render(<VietMap points={[HOME]} ariaLabel={LABEL} />)
  await waitFor(() => expect(view.created).toHaveLength(1))
  act(() => view.created[0].callbacks.onTilesUnavailable(true))
  expect(screen.getByRole('status')).toHaveTextContent('Không tải được bản đồ.')
  fireEvent.click(screen.getByRole('button', { name: 'Tải lại bản đồ' }))
  expect(view.created[0].retryTiles).toHaveBeenCalledTimes(1)
  act(() => view.created[0].callbacks.onTilesUnavailable(false))
  expect(screen.queryByText('Không tải được bản đồ.')).toBeNull()
})

test('Leaflet fails to load: the same line, and the reload builds the map again', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  view.fail = true
  render(<VietMap points={[HOME]} ariaLabel={LABEL} />)
  expect(await screen.findByText('Không tải được bản đồ.')).toBeInTheDocument()
  expect(warn).toHaveBeenCalled()
  view.fail = false
  fireEvent.click(screen.getByRole('button', { name: 'Tải lại bản đồ' }))
  await waitFor(() => expect(view.created[0]?.update).toHaveBeenCalledWith([HOME]))
  expect(screen.queryByText('Không tải được bản đồ.')).toBeNull()
  warn.mockRestore()
})

test('unmount destroys the map; StrictMode leaves exactly one live map', async () => {
  const { unmount } = render(<StrictMode><VietMap points={[HOME]} ariaLabel={LABEL} /></StrictMode>)
  await waitFor(() => expect(view.created.some((v) => v.update.mock.calls.length > 0)).toBe(true))
  expect(view.created.filter((v) => v.destroy.mock.calls.length === 0)).toHaveLength(1)
  unmount()
  expect(view.created.every((v) => v.destroy.mock.calls.length === 1)).toBe(true)
})
