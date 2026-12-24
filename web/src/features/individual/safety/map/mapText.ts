/** Texts of the street map, in Vietnamese only like the rest of the Safety calls tab. Shared by family and hospital. */

import type { MapPointKind } from './mapPoints'

export const MAP_VI = {
  point: { home: 'Nhà', last: 'Vị trí gần nhất' } satisfies Record<MapPointKind, string>,
  legend: 'Chú thích bản đồ',
  zoomIn: 'Phóng to',
  zoomOut: 'Thu nhỏ',
  loading: 'Đang tải bản đồ…',
  failed: 'Không tải được bản đồ.',
  reload: 'Tải lại bản đồ',
} as const

/** What the Leaflet part needs to write (set as text, never as HTML). */
export interface MapLabels {
  readonly point: Readonly<Record<MapPointKind, string>>
  readonly zoomIn: string
  readonly zoomOut: string
}
