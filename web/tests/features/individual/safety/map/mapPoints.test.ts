import { afterEach, vi } from 'vitest'
import { canShowMap, mapPointsOf } from '@/features/individual/safety/map/mapPoints'
import { isInVietnam, vietMapEnabled, vietmapKey, vietmapTileUrl } from '@/features/individual/safety/map/vietMapConfig'

afterEach(() => { vi.unstubAllEnvs() })

const HOME = { lat: 10.7769, lng: 106.7009 }
const LAST = { lat: 10.7771, lng: 106.7012, accuracyM: 18.4 }

test('points: home first, then the last position with its accuracy', () => {
  expect(mapPointsOf(HOME, LAST)).toEqual([
    { kind: 'home', lat: 10.7769, lng: 106.7009, accuracyM: null },
    { kind: 'last', lat: 10.7771, lng: 106.7012, accuracyM: 18.4 },
  ])
  expect(mapPointsOf(null, null)).toEqual([])
  expect(mapPointsOf(HOME, null).map((p) => p.kind)).toEqual(['home'])
})

test('an unknown, zero or broken accuracy draws no circle', () => {
  for (const accuracyM of [null, 0, -5, Number.NaN]) {
    expect(mapPointsOf(null, { ...LAST, accuracyM })[0].accuracyM).toBeNull()
  }
})

test('a map only with points, all inside Vietnam (Hoàng Sa and Trường Sa included)', () => {
  expect(canShowMap([])).toBe(false)
  expect(canShowMap(mapPointsOf(HOME, LAST))).toBe(true)
  expect(isInVietnam({ lat: 16.5, lng: 112 })).toBe(true) // Hoàng Sa
  expect(isInVietnam({ lat: 8.6, lng: 111.9 })).toBe(true) // Trường Sa
  // Sydney, Bangkok: the map could not show them, so none at all (not even for the home point in Vietnam).
  expect(canShowMap(mapPointsOf(HOME, { lat: -33.9, lng: 151.2, accuracyM: 10 }))).toBe(false)
  expect(canShowMap(mapPointsOf({ lat: 13.75, lng: 100.5 }, null))).toBe(false)
  expect(isInVietnam({ lat: Number.NaN, lng: 106 })).toBe(false)
})

test('the key is read at call time and trimmed; the tile URL is Vietmap only', () => {
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', '')
  expect(vietMapEnabled()).toBe(false)
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', '  k y  ')
  expect(vietmapKey()).toBe('k y')
  expect(vietMapEnabled()).toBe(true)
  expect(vietmapTileUrl('k y')).toBe('https://maps.vietmap.vn/maps/tiles/tm/{z}/{x}/{y}{r}.png?apikey=k%20y')
})
