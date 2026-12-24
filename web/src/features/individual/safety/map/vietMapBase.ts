import type * as Leaflet from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { MapLabels } from './mapText'
import { MAP_MAX_ZOOM, MAP_MIN_ZOOM, VIETNAM_LIMITS } from './vietMapConfig'

/** An SVG glyph as its elements and attributes. */
export type GlyphParts = ReadonlyArray<readonly [string, Readonly<Record<string, string>>]>

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Draws a glyph as SVG elements, so no HTML string is ever parsed. */
export function svgGlyph(parts: GlyphParts): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  for (const [tag, attrs] of parts) {
    const node = document.createElementNS(SVG_NS, tag)
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value)
    svg.append(node)
  }
  return svg
}

/** An empty Leaflet map held inside Vietnam, with our zoom buttons. Leaflet is imported here only. */
export async function openVietMap(
  host: HTMLElement,
  labels: Pick<MapLabels, 'zoomIn' | 'zoomOut'>,
): Promise<{ L: typeof Leaflet; map: Leaflet.Map }> {
  const leaflet = await import('leaflet')
  const L = (leaflet as { default?: typeof Leaflet }).default ?? leaflet
  const [south, west, north, east] = VIETNAM_LIMITS
  const map = L.map(host, {
    scrollWheelZoom: false,
    zoomControl: false,
    minZoom: MAP_MIN_ZOOM,
    maxZoom: MAP_MAX_ZOOM,
    maxBounds: [[south, west], [north, east]],
    maxBoundsViscosity: 1,
    worldCopyJump: false,
  })
  L.control.zoom({ position: 'topleft', zoomInTitle: labels.zoomIn, zoomOutTitle: labels.zoomOut }).addTo(map)
  map.attributionControl.setPrefix(false)
  return { L, map }
}
