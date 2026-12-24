import type * as Leaflet from 'leaflet'
import type { MapPoint, MapPointKind } from './mapPoints'
import type { MapLabels } from './mapText'
import { openVietMap, svgGlyph, type GlyphParts } from './vietMapBase'
import { FIT_LABEL_PADDING_PX, FIT_PADDING_PX, STREET_ZOOM } from './vietMapConfig'
import { attachVietMapTiles, type VietMapTiles } from './vietMapTiles'

/** Marker box (px); the point is its centre. The label sits beside it and does not change the anchor. */
const MARK_SIZE = 28
const MARK_ANCHOR = MARK_SIZE / 2

/** The last known position is drawn above home when the two overlap. */
const Z_OFFSET: Readonly<Record<MapPointKind, number>> = { home: 0, last: 500 }

/** Lucide glyphs (house, smartphone), drawn as SVG elements so no HTML string is ever parsed. */
const GLYPHS: Readonly<Record<MapPointKind, GlyphParts>> = {
  home: [
    ['path', { d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' }],
    ['path', { d: 'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
  ],
  last: [
    ['rect', { x: '5', y: '2', width: '14', height: '20', rx: '2', ry: '2' }],
    ['path', { d: 'M12 18h.01' }],
  ],
}

export interface VietMapCallbacks {
  readonly labels: MapLabels
  readonly onTilesUnavailable: (isUnavailable: boolean) => void
}

export interface VietMapView {
  /** Moves, adds or removes the points; the map itself is kept. */
  readonly update: (points: readonly MapPoint[]) => void
  readonly retryTiles: () => void
  readonly destroy: () => void
}

interface DrawnPoint {
  readonly marker: Leaflet.Marker
  circle: Leaflet.Circle | null
}

/** A shaped mark (square for home, round for the phone) with a visible label, written with `textContent`. */
function pinElement(kind: MapPointKind, label: string): HTMLElement {
  const pin = document.createElement('span')
  pin.className = `vm-pin vm-pin-${kind}`
  const mark = document.createElement('span')
  mark.className = 'vm-pin-mark'
  mark.append(svgGlyph(GLYPHS[kind]))
  const text = document.createElement('span')
  text.className = 'vm-pin-label'
  text.textContent = label
  pin.append(mark, text)
  return pin
}

/**
 * The imperative Leaflet street map (bdx-web `createStreetMap`, cut down to two points). This module is
 * loaded only through `import()`, so the page's first bundle does not carry Leaflet.
 *
 * Framing: the first points are fitted (one point at street zoom). When a position moves on a later poll, the view
 * follows it only while the user has not panned or zoomed; a point that first appears is always brought into view.
 */
export async function createVietMap(host: HTMLElement, callbacks: VietMapCallbacks): Promise<VietMapView> {
  const { L, map } = await openVietMap(host, callbacks.labels)

  const drawn = new Map<MapPointKind, DrawnPoint>()
  let current: readonly MapPoint[] = []
  let drawnKey = ''
  let tiles: VietMapTiles | null = null
  let isUserMoved = false
  let hasFramed = false

  const markUserMoved = () => {
    isUserMoved = true
  }
  host.addEventListener('pointerdown', markUserMoved)
  host.addEventListener('keydown', markUserMoved)

  const frame = (animate: boolean) => {
    if (current.length === 0) return
    if (current.length === 1) {
      map.setView([current[0].lat, current[0].lng], STREET_ZOOM, { animate })
      return
    }
    const bounds = L.latLngBounds(current.map((p) => [p.lat, p.lng] as [number, number]))
    map.fitBounds(bounds, { paddingTopLeft: [FIT_PADDING_PX, FIT_PADDING_PX], paddingBottomRight: [FIT_LABEL_PADDING_PX, FIT_PADDING_PX], maxZoom: STREET_ZOOM, animate })
  }

  const observer = typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(() => {
      map.invalidateSize({ pan: false })
      if (hasFramed && !isUserMoved) frame(false)
    })
  observer?.observe(host)

  const place = (p: MapPoint): boolean => {
    const at: [number, number] = [p.lat, p.lng]
    const old = drawn.get(p.kind)
    if (old) {
      old.marker.setLatLng(at)
      if (p.accuracyM === null) {
        old.circle?.remove()
        old.circle = null
      } else if (old.circle) {
        old.circle.setLatLng(at)
        old.circle.setRadius(p.accuracyM)
      } else {
        old.circle = accuracyCircle(at, p.accuracyM)
      }
      return false
    }
    const label = callbacks.labels.point[p.kind]
    const marker = L.marker(at, {
      icon: L.divIcon({ className: 'vm-marker', html: pinElement(p.kind, label), iconSize: [MARK_SIZE, MARK_SIZE], iconAnchor: [MARK_ANCHOR, MARK_ANCHOR] }),
      title: label,
      alt: label,
      keyboard: false,
      zIndexOffset: Z_OFFSET[p.kind],
    }).addTo(map)
    drawn.set(p.kind, { marker, circle: p.accuracyM === null ? null : accuracyCircle(at, p.accuracyM) })
    return true
  }

  function accuracyCircle(at: [number, number], radiusM: number): Leaflet.Circle {
    return L.circle(at, { radius: radiusM, className: 'vm-accuracy', weight: 1, interactive: false }).addTo(map)
  }

  return {
    update: (points) => {
      // The page passes a new array on every render; unchanged contents leave the map alone.
      const key = JSON.stringify(points)
      if (key === drawnKey) return
      drawnKey = key
      current = points
      const kinds = new Set(points.map((p) => p.kind))
      for (const [kind, old] of drawn) {
        if (kinds.has(kind)) continue
        old.marker.remove()
        old.circle?.remove()
        drawn.delete(kind)
      }
      let isNewPoint = false
      for (const p of points) isNewPoint = place(p) || isNewPoint
      if (isNewPoint) isUserMoved = false
      if (!isUserMoved) frame(hasFramed)
      hasFramed = true
      // Tiles only after the first framing, so no tile of a default view is fetched and dropped.
      tiles ??= attachVietMapTiles(L, map, callbacks.onTilesUnavailable)
    },
    retryTiles: () => tiles?.retry(),
    destroy: () => {
      observer?.disconnect()
      host.removeEventListener('pointerdown', markUserMoved)
      host.removeEventListener('keydown', markUserMoved)
      tiles?.destroy()
      map.off()
      map.remove()
    },
  }
}
