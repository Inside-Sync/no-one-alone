'use client'

import { useEffect, useRef, useState } from 'react'
import { MAP_VI } from './mapText'

type Status = 'loading' | 'ready' | 'failed'

/** What the frame needs of an imperative map view. */
export interface FramedView {
  readonly retryTiles: () => void
  readonly destroy: () => void
}

export interface MapFrameProps<V extends FramedView> {
  readonly ariaLabel: string
  /** Builds the map in `host`. Must keep its identity between renders: a new function builds a new map. */
  readonly open: (host: HTMLElement, onTilesUnavailable: (isUnavailable: boolean) => void) => Promise<V>
  /** Called with the view once it is ready and after every render that changes this function. */
  readonly draw: (view: V) => void
}

/**
 * The box a street map lives in: builds it, shows "Đang tải bản đồ…", and when the map or its tiles fail puts a short
 * line and "Tải lại bản đồ" in its place, so a broken map never reads as an empty one.
 */
export function MapFrame<V extends FramedView>({ ariaLabel, open, draw }: MapFrameProps<V>) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<V | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [isTilesUnavailable, setIsTilesUnavailable] = useState(false)
  /** Bumped by "Tải lại bản đồ" after Leaflet itself failed to load: the map is built again. */
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let isDisposed = false
    const start = async () => {
      try {
        const view = await open(host, (isUnavailable) => {
          if (!isDisposed) setIsTilesUnavailable(isUnavailable)
        })
        if (isDisposed) {
          view.destroy()
          return
        }
        viewRef.current = view
        setStatus('ready')
      } catch (error) {
        console.warn('[safety-map] The street map could not be opened.', error)
        if (!isDisposed) setStatus('failed')
      }
    }
    void start()
    return () => {
      isDisposed = true
      viewRef.current?.destroy()
      viewRef.current = null
    }
  }, [attempt, open])

  useEffect(() => {
    if (status === 'ready' && viewRef.current) draw(viewRef.current)
  }, [draw, status])

  const handleReload = () => {
    if (status === 'failed') {
      setStatus('loading')
      setAttempt((n) => n + 1)
      return
    }
    viewRef.current?.retryTiles()
  }

  return (
    <div className="vm-frame">
      <div ref={hostRef} className="vm-host" role="region" aria-label={ariaLabel} />
      {status === 'loading' && <p className="vm-cover" role="status">{MAP_VI.loading}</p>}
      {(status === 'failed' || isTilesUnavailable) && (
        <div className="vm-cover vm-failed" role="status">
          <p>{MAP_VI.failed}</p>
          <button type="button" className="btn soft sm" onClick={handleReload}>{MAP_VI.reload}</button>
        </div>
      )}
    </div>
  )
}
