/**
 * The street map of the Safety calls tab: Vietmap raster tiles in Leaflet, as bdx-web's `network-map/street` does it.
 * Only Vietmap tiles: they write "Quần Đảo Hoàng Sa" and "Quần Đảo Trường Sa" correctly. Never another tile provider,
 * and no foreign fallback when Vietmap fails.
 *
 * `VITE_VIETMAP_TILEMAP_KEY` is a display key: it is visible in the browser by design and limited to our domains in the
 * Vietmap Console. It is read at call time (so tests can stub it) and never logged, nor is any tile URL.
 */

/** Tile URL template (`tm` style; Leaflet turns `{r}` into `@2x` on high-density screens). */
export function vietmapTileUrl(apiKey: string): string {
  return `https://maps.vietmap.vn/maps/tiles/tm/{z}/{x}/{y}{r}.png?apikey=${encodeURIComponent(apiKey)}`
}

/** Fixed credit line (our own constant, never built from data). */
export const VIETMAP_ATTRIBUTION = '&copy; <a href="https://maps.vietmap.vn" target="_blank" rel="noreferrer">VIETMAP</a>'

/** Vietmap has tiles up to this zoom; deeper, Leaflet scales the tiles of this level. */
export const VIETMAP_MAX_NATIVE_ZOOM = 18
export const MAP_MAX_ZOOM = 19
export const MAP_MIN_ZOOM = 5

/** Zoom for a single point, and the most a two-point fit may zoom in: street level. */
export const STREET_ZOOM = 16

/** Room (px) kept around the points when both are fitted in view. */
export const FIT_PADDING_PX = 36
/** Room kept on the right when fitting two points: the marker label ("Vị trí gần nhất") sits to the right of its pin. */
export const FIT_LABEL_PADDING_PX = 130

/** No tile loaded after this long: the map is reported as not loaded (with a reload button). */
export const TILE_TIMEOUT_MS = 6_000

/** Fewest failed tiles before the tile server is taken as broken (and only when failures outnumber loads two to one). */
export const MIN_FAILED_TILES = 3

/** [south, west, north, east] in degrees. */
export type GeoBounds = readonly [south: number, west: number, north: number, east: number]

/** Vietnam, Hoàng Sa and Trường Sa included (bdx-web `VIETNAM_LIMITS`): the tile bounds and the panning limit. */
export const VIETNAM_LIMITS: GeoBounds = [7.5, 101.7, 23.7, 118]

/** The Vietmap key, trimmed; empty when not configured. */
export const vietmapKey = (): string => String(import.meta.env.VITE_VIETMAP_TILEMAP_KEY ?? '').trim()

/** True when a key is set: without one there is no map area at all. */
export const vietMapEnabled = (): boolean => vietmapKey() !== ''

/** A point the map can show: inside the Vietnam limits (a map that cannot show the point would mislead). */
export function isInVietnam(p: { readonly lat: number; readonly lng: number }): boolean {
  const [south, west, north, east] = VIETNAM_LIMITS
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat >= south && p.lat <= north && p.lng >= west && p.lng <= east
}
