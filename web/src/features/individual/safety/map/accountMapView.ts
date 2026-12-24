import type * as Leaflet from 'leaflet'
import type { MapLabels } from './mapText'
import { PERSON_PATHS } from './personGlyph'
import { openVietMap, svgGlyph, type GlyphParts } from './vietMapBase'
import { FIT_LABEL_PADDING_PX, FIT_PADDING_PX } from './vietMapConfig'
import { attachVietMapTiles, type VietMapTiles } from './vietMapTiles'

/** One account on the map. `label` is read out and shown on hover; `name` is written beside an alert or chosen pin. */
export interface AccountPin {
  readonly id: string
  readonly lat: number
  readonly lng: number
  readonly name: string
  readonly label: string
  readonly isAlert: boolean
  /** An alert a hospital already took: calmer, and `note` says who has it. */
  readonly isHandled?: boolean
  readonly note?: string | null
}

export interface AccountMapView {
  readonly update: (pins: readonly AccountPin[], selectedId: string | null, onSelect: (id: string) => void) => void
  readonly retryTiles: () => void
  readonly destroy: () => void
}

/** Touch target (px) of every marker; the drawn person is smaller. */
const MARKER_SIZE = 44
/** Alerts are drawn above everyone else. */
const ALERT_Z_OFFSET = 1000
/** District level: the closest the first framing goes. */
const FIT_MAX_ZOOM = 14

const PERSON_GLYPH: GlyphParts = PERSON_PATHS.map((d) => ['path', { d }] as const)
/** Lucide triangle-alert. */
const ALERT_GLYPH: GlyphParts = [
  ['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }],
  ['path', { d: 'M12 9v4' }],
  ['path', { d: 'M12 17h.01' }],
]

interface DrawnPin {
  readonly marker: Leaflet.Marker
  readonly pin: HTMLElement
  readonly note: HTMLElement
  isAlert: boolean
}

function pinElement(name: string): { pin: HTMLElement; note: HTMLElement } {
  const pin = document.createElement('span')
  pin.className = 'am-pin'
  const text = document.createElement('span')
  text.className = 'am-pin-name'
  text.textContent = name
  const note = document.createElement('span')
  note.className = 'am-pin-note'
  text.append(note)
  const warning = document.createElement('span')
  warning.className = 'am-pin-warning'
  warning.append(svgGlyph(ALERT_GLYPH))
  pin.append(svgGlyph(PERSON_GLYPH), warning, text)
  return { pin, note }
}

/**
 * The Leaflet map of many accounts. All of them are framed once; after that the view moves only to bring a new alert or
 * a newly chosen account on screen, and never while they are already visible.
 */
export async function createAccountMap(host: HTMLElement, { labels, onTilesUnavailable }: {
  readonly labels: Pick<MapLabels, 'zoomIn' | 'zoomOut'>
  readonly onTilesUnavailable: (isUnavailable: boolean) => void
}): Promise<AccountMapView> {
  const { L, map } = await openVietMap(host, labels)
  const drawn = new Map<string, DrawnPin>()
  let tiles: VietMapTiles | null = null
  let selected: string | null = null
  let select: (id: string) => void = () => {}

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => map.invalidateSize({ pan: false }))
  observer?.observe(host)

  const add = (p: AccountPin): DrawnPin => {
    const { pin, note } = pinElement(p.name)
    const marker = L.marker([p.lat, p.lng], {
      icon: L.divIcon({ className: 'am-marker', html: pin, iconSize: [MARKER_SIZE, MARKER_SIZE] }),
      keyboard: true,
    }).addTo(map)
    marker.on('click', () => select(p.id))
    // Leaflet turns Enter into a click only for markers with a popup.
    marker.getElement()?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      select(p.id)
    })
    const added = { marker, pin, note, isAlert: false }
    drawn.set(p.id, added)
    return added
  }

  return {
    update: (pins, selectedId, onSelect) => {
      select = onSelect
      if (pins.length === 0 && tiles === null) return
      const isFirst = tiles === null
      // Framed before any marker is added: Leaflet makes a marker's element only once the map has a view.
      if (isFirst) {
        map.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number])), {
          paddingTopLeft: [FIT_PADDING_PX, FIT_PADDING_PX],
          paddingBottomRight: [FIT_LABEL_PADDING_PX, FIT_PADDING_PX],
          maxZoom: FIT_MAX_ZOOM,
          animate: false,
        })
      }
      const ids = new Set(pins.map((p) => p.id))
      for (const [id, old] of drawn) {
        if (ids.has(id)) continue
        old.marker.remove()
        drawn.delete(id)
      }
      let focus: AccountPin | null = null
      for (const p of pins) {
        const d = drawn.get(p.id) ?? add(p)
        const isSelected = p.id === selectedId
        if ((p.isAlert && !d.isAlert) || (isSelected && selected !== p.id)) focus = p
        d.isAlert = p.isAlert
        d.marker.setLatLng([p.lat, p.lng])
        d.marker.setZIndexOffset(p.isAlert ? ALERT_Z_OFFSET : 0)
        d.pin.classList.toggle('is-alert', p.isAlert)
        d.pin.classList.toggle('is-handled', p.isAlert && p.isHandled === true)
        d.pin.classList.toggle('is-selected', isSelected)
        d.note.textContent = p.note ?? ''
        const element = d.marker.getElement()
        element?.setAttribute('aria-label', p.label)
        element?.setAttribute('title', p.label)
      }
      selected = selectedId
      if (focus && !isFirst && !map.getBounds().contains([focus.lat, focus.lng])) {
        map.panTo([focus.lat, focus.lng])
      }
      // Tiles only after the first framing, so no tile of a default view is fetched and dropped.
      tiles ??= attachVietMapTiles(L, map, onTilesUnavailable)
    },
    retryTiles: () => tiles?.retry(),
    destroy: () => {
      observer?.disconnect()
      tiles?.destroy()
      map.off()
      map.remove()
    },
  }
}
