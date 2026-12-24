/** Pure rules of the street map: which points it shows, and whether it may show them at all. */

import { isInVietnam } from './vietMapConfig'

/** Home, and the phone's last known position. */
export type MapPointKind = 'home' | 'last'

/** One point on the street map. Degrees (WGS84); accuracy in metres when known. */
export interface MapPoint {
  readonly kind: MapPointKind
  readonly lat: number
  readonly lng: number
  readonly accuracyM: number | null
}

interface PositionLike { readonly lat: number; readonly lng: number }
interface FixLike extends PositionLike { readonly accuracyM: number | null }

/** The points of a place (family `Place` or hospital `CasePlace`): home first, then the last known position. */
export function mapPointsOf(home: PositionLike | null, last: FixLike | null): MapPoint[] {
  return [
    ...(home ? [{ kind: 'home' as const, lat: home.lat, lng: home.lng, accuracyM: null }] : []),
    ...(last ? [{ kind: 'last' as const, lat: last.lat, lng: last.lng, accuracyM: positiveOrNull(last.accuracyM) }] : []),
  ]
}

const positiveOrNull = (m: number | null): number | null => (m !== null && Number.isFinite(m) && m > 0 ? m : null)

/** A map is shown only with at least one point and every point inside Vietnam; otherwise text and links only. */
export const canShowMap = (points: readonly MapPoint[]): boolean => points.length > 0 && points.every(isInVietnam)
