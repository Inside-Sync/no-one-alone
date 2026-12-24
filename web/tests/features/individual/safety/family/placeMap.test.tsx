import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { createVietMap } from '@/features/individual/safety/map/vietMapView'
import { PlaceBlock } from '@/features/individual/safety/PlaceBlock'
import { incident, NOW } from '../fixtures'

/** The family place block shows the Vietmap street map (Leaflet view replaced) and keeps its text and links. */
const update = vi.hoisted(() => vi.fn())
vi.mock('@/features/individual/safety/map/vietMapView', () => ({
  createVietMap: vi.fn(async () => ({ update, retryTiles: vi.fn(), destroy: vi.fn() })),
}))

beforeEach(() => {
  vi.mocked(createVietMap).mockClear()
  update.mockClear()
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', 'test-key')
})
afterEach(() => { vi.unstubAllEnvs() })

const links = () => screen.getAllByRole('link', { name: 'Mở trong Google Maps' })

test('home and the last position go to the street map; address and Google Maps links stay', async () => {
  render(<PlaceBlock incident={incident()} name="Bà Lan" now={NOW} />)
  expect(screen.getByRole('region', { name: 'Bản đồ vị trí của Bà Lan' })).toBeInTheDocument()
  await waitFor(() => expect(update).toHaveBeenCalledWith([
    { kind: 'home', lat: 10.7769, lng: 106.7009, accuracyM: null },
    { kind: 'last', lat: 10.7771, lng: 106.7012, accuracyM: 18.4 },
  ]))
  expect(screen.getByText('12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh')).toBeInTheDocument()
  expect(links()).toHaveLength(2)
  expect(links()[0]).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=10.7771,106.7012')
})

test('no key: no map area, the text and links are unchanged', () => {
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', '')
  render(<PlaceBlock incident={incident()} name="Bà Lan" now={NOW} />)
  expect(screen.queryByRole('region', { name: /Bản đồ/ })).toBeNull()
  expect(createVietMap).not.toHaveBeenCalled()
  expect(links()).toHaveLength(2)
})

test('a last position outside Vietnam: no map, the links remain', () => {
  render(<PlaceBlock incident={incident({ lastLocation: { lat: -33.9, lng: 151.2, accuracyM: 10, capturedAt: '2026-12-23T14:31:00Z' } })} name="Bà Lan" now={NOW} />)
  expect(screen.queryByRole('region', { name: /Bản đồ/ })).toBeNull()
  expect(createVietMap).not.toHaveBeenCalled()
  expect(links()).toHaveLength(2)
})

test('nothing shared: the plain line, no map', () => {
  render(<PlaceBlock incident={incident({ address: null, homeLat: null, homeLng: null, lastLocation: null })} name="Bà Lan" now={NOW} />)
  expect(screen.getByText('Không có vị trí được chia sẻ')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: /Bản đồ/ })).toBeNull()
})
