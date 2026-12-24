import type * as Leaflet from 'leaflet'
import {
  MAP_MAX_ZOOM,
  MIN_FAILED_TILES,
  TILE_TIMEOUT_MS,
  VIETMAP_ATTRIBUTION,
  VIETMAP_MAX_NATIVE_ZOOM,
  VIETNAM_LIMITS,
  vietmapKey,
  vietmapTileUrl,
} from './vietMapConfig'

export interface VietMapTiles {
  readonly retry: () => void
  readonly destroy: () => void
}

/**
 * Adds the Vietmap tile layer (bdx-web `attachStreetTiles`). No key, no tile after `TILE_TIMEOUT_MS`, or more failures
 * than loads reports `onUnavailable(true)`, so the page can offer a reload. Never switches to another provider. The key
 * and the tile URL are never logged.
 */
export function attachVietMapTiles(
  L: typeof Leaflet,
  map: Leaflet.Map,
  onUnavailable: (isUnavailable: boolean) => void,
): VietMapTiles {
  const [south, west, north, east] = VIETNAM_LIMITS
  let layer: Leaflet.TileLayer | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  const open = () => {
    clearTimeout(timer)
    if (layer) map.removeLayer(layer)
    layer = null
    const apiKey = vietmapKey()
    if (!apiKey) {
      onUnavailable(true)
      return
    }
    onUnavailable(false)
    const next = L.tileLayer(vietmapTileUrl(apiKey), {
      maxZoom: MAP_MAX_ZOOM,
      maxNativeZoom: VIETMAP_MAX_NATIVE_ZOOM,
      noWrap: true,
      bounds: [[south, west], [north, east]],
      referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: VIETMAP_ATTRIBUTION,
    })
    layer = next
    let loaded = 0
    let failed = 0
    const giveUp = () => {
      if (layer === next) onUnavailable(true)
    }
    const startTimer = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (loaded === 0) giveUp()
      }, TILE_TIMEOUT_MS)
    }
    next.on('loading', () => {
      loaded = 0
      failed = 0
      startTimer()
    })
    next.on('tileerror', () => {
      failed += 1
      if (failed >= MIN_FAILED_TILES && failed > loaded * 2) giveUp()
    })
    next.on('tileload', () => {
      loaded += 1
      clearTimeout(timer)
      if (layer === next) onUnavailable(false)
    })
    startTimer()
    next.addTo(map)
  }

  open()
  return {
    retry: () => {
      map.invalidateSize({ pan: false })
      open()
    },
    destroy: () => {
      clearTimeout(timer)
      layer?.off()
    },
  }
}
