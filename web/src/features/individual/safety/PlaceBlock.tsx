'use client'

import { Icon } from '@/components/ui/Icon'
import { accuracyOf, fixAge, mapsLink, placeOf, type Position } from './incident'
import { mapPointsOf } from './map/mapPoints'
import { VietMap } from './map/VietMap'
import { VI } from './text'
import type { WatchedIncident } from './types'

function MapsLink({ at }: { at: Position }) {
  return (
    <a className="sf-maplink" href={mapsLink(at)} target="_blank" rel="noopener noreferrer">
      <span className="ic"><Icon name="map-pin" /></span>{VI.place.openMaps}
    </a>
  )
}

/**
 * Where the person is: the home address, the home position and the phone's last known position with its age and
 * accuracy. A Vietmap street map of home and the last position when a key is set and both lie in Vietnam (map/VietMap);
 * the text and the "Open in Google Maps" links always stay. With nothing shared, a plain line that says so. Never the
 * demo city.
 */
export function PlaceBlock({ incident, name, now }: { incident: WatchedIncident; name: string; now: number }) {
  const place = placeOf(incident)
  const nothing = !place.address && !place.home && !place.last
  const age = place.last ? fixAge(place.last, now) : null

  return (
    <section className="sf-place" aria-label={VI.place.title}>
      <h3><span className="ic"><Icon name="map-pin" /></span>{VI.place.title}</h3>
      {nothing && <p className="sf-muted">{VI.place.notShared}</p>}
      <VietMap points={mapPointsOf(place.home, place.last)} ariaLabel={VI.place.mapLabel(name)} />
      <dl className="sf-facts">
        {place.address && (
          <div><dt>{VI.place.address}</dt><dd>{place.address}</dd></div>
        )}
        {place.last && (
          <div>
            <dt>{VI.place.last}</dt>
            <dd>
              {age && <span>{VI.place.lastMeta(age, accuracyOf(place.last))}</span>}
              <MapsLink at={place.last} />
            </dd>
          </div>
        )}
        {place.home && (
          <div><dt>{VI.place.home}</dt><dd><MapsLink at={place.home} /></dd></div>
        )}
      </dl>
    </section>
  )
}
