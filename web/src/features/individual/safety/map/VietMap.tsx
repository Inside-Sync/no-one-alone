'use client'

import { useCallback } from 'react'
import { MapFrame } from './MapFrame'
import { canShowMap, type MapPoint } from './mapPoints'
import { MAP_VI } from './mapText'
import { vietMapEnabled } from './vietMapConfig'
import type { VietMapView } from './vietMapView'

/** Order and wording of the legend under the map: the same shapes as the markers, so colour is never the only cue. */
const LEGEND: ReadonlyArray<MapPoint['kind']> = ['home', 'last']

type ViewModule = typeof import('./vietMapView')

/** One shared load of the Leaflet part for every map on the page; a failed load is forgotten so a reload tries again. */
let viewModule: Promise<ViewModule> | null = null
function loadViewModule(): Promise<ViewModule> {
  viewModule ??= import('./vietMapView').catch((error: unknown) => {
    viewModule = null
    throw error
  })
  return viewModule
}

/**
 * A Vietmap street map of a person's home and last known position (Leaflet, loaded with `import()` only when shown).
 * Renders nothing without a key, without points, or when a point lies outside Vietnam: the address and the Google Maps
 * links around it stay the source of truth. When the map or its tiles fail, a short line and "Tải lại bản đồ" take its
 * place, so a broken map never reads as "no location".
 */
export function VietMap({ points, ariaLabel }: { points: readonly MapPoint[]; ariaLabel: string }) {
  if (!vietMapEnabled() || !canShowMap(points)) return null
  return <VietMapCanvas points={points} ariaLabel={ariaLabel} />
}

const openView = async (host: HTMLElement, onTilesUnavailable: (isUnavailable: boolean) => void): Promise<VietMapView> => {
  const { createVietMap } = await loadViewModule()
  return createVietMap(host, {
    labels: { point: MAP_VI.point, zoomIn: MAP_VI.zoomIn, zoomOut: MAP_VI.zoomOut },
    onTilesUnavailable,
  })
}

function VietMapCanvas({ points, ariaLabel }: { points: readonly MapPoint[]; ariaLabel: string }) {
  // The view ignores a call whose points did not change, so a new array on every poll costs nothing.
  const draw = useCallback((view: VietMapView) => view.update(points), [points])
  return (
    <div className="vm">
      <MapFrame ariaLabel={ariaLabel} open={openView} draw={draw} />
      <ul className="vm-legend" aria-label={MAP_VI.legend}>
        {LEGEND.filter((kind) => points.some((p) => p.kind === kind)).map((kind) => (
          <li key={kind}><i aria-hidden="true" className={`vm-key vm-key-${kind}`} />{MAP_VI.point[kind]}</li>
        ))}
      </ul>
    </div>
  )
}
