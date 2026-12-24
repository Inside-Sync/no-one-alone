import { afterEach, beforeEach, vi } from 'vitest'
import type { MapPoint } from '@/features/individual/safety/map/mapPoints'

/** A small stand-in for Leaflet: records what the view asks of it. jsdom cannot run the real one. */
const fake = vi.hoisted(() => {
  type Handler = () => void
  const evented = () => {
    const handlers = new Map<string, Handler[]>()
    return {
      handlers,
      on(name: string, fn: Handler) { handlers.set(name, [...(handlers.get(name) ?? []), fn]); return this },
      off() { handlers.clear(); return this },
      emit(name: string) { for (const fn of handlers.get(name) ?? []) fn() },
    }
  }
  const state = {
    maps: [] as Array<Record<string, unknown> & { opts: Record<string, unknown> }>,
    markers: [] as Array<{ at: unknown; opts: { icon: { html: HTMLElement }; title: string }; setLatLng: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> }>,
    circles: [] as Array<{ at: unknown; opts: { radius: number }; setLatLng: ReturnType<typeof vi.fn>; setRadius: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> }>,
    layers: [] as Array<{ url: string; opts: Record<string, unknown>; emit: (name: string) => void }>,
    zoom: [] as Array<Record<string, unknown>>,
  }
  const L = {
    map: (host: HTMLElement, opts: Record<string, unknown>) => {
      const m = {
        host, opts, ...evented(),
        setView: vi.fn(), fitBounds: vi.fn(), invalidateSize: vi.fn(), removeLayer: vi.fn(), remove: vi.fn(),
        attributionControl: { setPrefix: vi.fn() },
      }
      state.maps.push(m)
      return m
    },
    control: { zoom: (opts: Record<string, unknown>) => { state.zoom.push(opts); return { addTo: () => undefined } } },
    divIcon: (opts: unknown) => opts,
    latLngBounds: (points: unknown) => ({ points }),
    marker: (at: unknown, opts: never) => {
      const m = { at, opts, setLatLng: vi.fn(), remove: vi.fn(), addTo() { return m } }
      state.markers.push(m)
      return m
    },
    circle: (at: unknown, opts: never) => {
      const c = { at, opts, setLatLng: vi.fn(), setRadius: vi.fn(), remove: vi.fn(), addTo() { return c } }
      state.circles.push(c)
      return c
    },
    tileLayer: (url: string, opts: Record<string, unknown>) => {
      const layer = { url, opts, ...evented(), addTo() { return layer } }
      state.layers.push(layer)
      return layer
    },
  }
  return { L, state }
})

vi.mock('leaflet', () => ({ default: fake.L }))

const { createVietMap } = await import('@/features/individual/safety/map/vietMapView')
const { TILE_TIMEOUT_MS } = await import('@/features/individual/safety/map/vietMapConfig')

const HOME: MapPoint = { kind: 'home', lat: 10.7769, lng: 106.7009, accuracyM: null }
const LAST: MapPoint = { kind: 'last', lat: 10.7771, lng: 106.7012, accuracyM: 18 }
const LABELS = { point: { home: 'Nhà', last: 'Vị trí gần nhất' }, zoomIn: 'Phóng to', zoomOut: 'Thu nhỏ' }

let host: HTMLDivElement
let onTilesUnavailable: ReturnType<typeof vi.fn<(isUnavailable: boolean) => void>>

beforeEach(() => {
  vi.stubEnv('VITE_VIETMAP_TILEMAP_KEY', 'test-key')
  fake.state.maps.length = 0
  fake.state.markers.length = 0
  fake.state.circles.length = 0
  fake.state.layers.length = 0
  fake.state.zoom.length = 0
  host = document.createElement('div')
  onTilesUnavailable = vi.fn<(isUnavailable: boolean) => void>()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

const open = (labels = LABELS) => createVietMap(host, { labels, onTilesUnavailable })
const map = () => fake.state.maps[0] as unknown as { opts: Record<string, unknown>; setView: ReturnType<typeof vi.fn>; fitBounds: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; invalidateSize: ReturnType<typeof vi.fn> }

test('no scroll-wheel trap, Vietnamese zoom titles, panning held to Vietnam', async () => {
  await open()
  expect(map().opts).toMatchObject({ scrollWheelZoom: false, maxBounds: [[7.5, 101.7], [23.7, 118]] })
  expect(fake.state.zoom[0]).toMatchObject({ zoomInTitle: 'Phóng to', zoomOutTitle: 'Thu nhỏ' })
})

test('Vietmap tiles only, after the first framing, with the bdx-web options', async () => {
  const view = await open()
  expect(fake.state.layers).toHaveLength(0)
  view.update([HOME])
  expect(fake.state.layers).toHaveLength(1)
  const layer = fake.state.layers[0]
  expect(layer.url.startsWith('https://maps.vietmap.vn/maps/tiles/tm/{z}/{x}/{y}{r}.png?apikey=')).toBe(true)
  expect(layer.opts).toMatchObject({ maxNativeZoom: 18, referrerPolicy: 'strict-origin-when-cross-origin', noWrap: true })
  expect(String(layer.opts.attribution)).toContain('VIETMAP')
})

test('two shaped markers with visible labels set as text; an accuracy circle only when known', async () => {
  const view = await open({ ...LABELS, point: { home: '<b>Nhà</b>', last: 'Vị trí gần nhất' } })
  view.update([HOME, LAST])
  const [home, last] = fake.state.markers
  expect(home.opts.icon.html.className).toBe('vm-pin vm-pin-home')
  expect(last.opts.icon.html.className).toBe('vm-pin vm-pin-last')
  // A label is text, never parsed as HTML.
  expect(home.opts.icon.html.textContent).toBe('<b>Nhà</b>')
  expect(home.opts.icon.html.querySelector('b')).toBeNull()
  expect(last.opts.icon.html.querySelector('.vm-pin-label')?.textContent).toBe('Vị trí gần nhất')
  expect(fake.state.circles).toHaveLength(1)
  expect(fake.state.circles[0].opts.radius).toBe(18)
})

test('one point: street zoom; two points: fitted, never closer than street zoom', async () => {
  const view = await open()
  view.update([HOME])
  expect(map().setView).toHaveBeenCalledWith([10.7769, 106.7009], 16, { animate: false })
  view.update([HOME, LAST])
  expect(map().fitBounds).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ maxZoom: 16 }))
})

test('a moved position moves the marker (no new map, no new marker); unchanged points do nothing', async () => {
  const view = await open()
  view.update([HOME, LAST])
  const fits = map().fitBounds.mock.calls.length
  view.update([HOME, LAST].map((p) => ({ ...p })))
  expect(map().fitBounds.mock.calls.length).toBe(fits)
  view.update([HOME, { ...LAST, lat: 10.78, accuracyM: 40 }])
  expect(fake.state.maps).toHaveLength(1)
  expect(fake.state.markers).toHaveLength(2)
  expect(fake.state.markers[1].setLatLng).toHaveBeenCalledWith([10.78, 106.7012])
  expect(fake.state.circles[0].setRadius).toHaveBeenCalledWith(40)
  // Accuracy no longer known: the circle goes.
  view.update([HOME, { ...LAST, lat: 10.78, accuracyM: null }])
  expect(fake.state.circles[0].remove).toHaveBeenCalled()
})

test('after the user moves the map, a moving point does not re-centre it; a point that first appears does', async () => {
  const view = await open()
  view.update([HOME])
  host.dispatchEvent(new Event('pointerdown'))
  map().setView.mockClear()
  view.update([{ ...HOME, lat: 10.8 }])
  expect(map().setView).not.toHaveBeenCalled()
  view.update([{ ...HOME, lat: 10.8 }, LAST])
  expect(map().fitBounds).toHaveBeenCalled()
})

test('tile failures: more errors than loads reports the map as not loaded; a reload opens the tiles again', async () => {
  const view = await open()
  view.update([HOME])
  const layer = fake.state.layers[0]
  layer.emit('tileload')
  layer.emit('tileerror')
  layer.emit('tileerror')
  expect(onTilesUnavailable).not.toHaveBeenLastCalledWith(true)
  layer.emit('tileerror')
  expect(onTilesUnavailable).toHaveBeenLastCalledWith(true)
  view.retryTiles()
  expect(map().invalidateSize).toHaveBeenCalled()
  expect(fake.state.layers).toHaveLength(2)
  expect(onTilesUnavailable).toHaveBeenLastCalledWith(false)
})

test('no tile at all within the timeout reports the map as not loaded', async () => {
  vi.useFakeTimers()
  const view = await open()
  view.update([HOME])
  vi.advanceTimersByTime(TILE_TIMEOUT_MS)
  expect(onTilesUnavailable).toHaveBeenLastCalledWith(true)
})

test('destroy removes the map, its listeners and the pending tile timer', async () => {
  vi.useFakeTimers()
  const view = await open()
  view.update([HOME])
  view.destroy()
  expect(map().remove).toHaveBeenCalled()
  vi.advanceTimersByTime(TILE_TIMEOUT_MS)
  expect(onTilesUnavailable).not.toHaveBeenCalledWith(true)
})
