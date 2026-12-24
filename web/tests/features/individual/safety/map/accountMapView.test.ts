import { fireEvent } from '@testing-library/react'
import { vi } from 'vitest'
import { createAccountMap, type AccountPin } from '@/features/individual/safety/map/accountMapView'

vi.mock('@/features/individual/safety/map/vietMapTiles', () => ({ attachVietMapTiles: () => ({ retry: vi.fn(), destroy: vi.fn() }) }))

const pin = (id: string, isAlert = false): AccountPin =>
  ({ id, lat: 10.77, lng: 106.69 + Number(id) / 100, name: `Tên ${id}`, label: `Nhãn ${id}`, isAlert })

test('draws every account, turns one red and back on the same marker, and selects by click or Enter', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const onSelect = vi.fn()
  const view = await createAccountMap(host, { labels: { zoomIn: '+', zoomOut: '-' }, onTilesUnavailable: vi.fn() })
  const marker = (id: string) => host.querySelector<HTMLElement>(`.am-marker[aria-label="Nhãn ${id}"]`)!

  view.update([pin('1'), pin('2'), pin('3')], null, onSelect)
  expect(host.querySelectorAll('.am-marker')).toHaveLength(3)
  expect(host.querySelectorAll('.is-alert')).toHaveLength(0)
  const second = marker('2')

  view.update([pin('1'), pin('2', true), pin('3')], '2', onSelect)
  expect(marker('2')).toBe(second)
  expect(second.querySelector('.am-pin')).toHaveClass('is-alert', 'is-selected')
  expect(host.querySelectorAll('.is-alert')).toHaveLength(1)

  fireEvent.click(marker('1'))
  expect(onSelect).toHaveBeenLastCalledWith('1')
  expect(marker('3')).toHaveAttribute('tabindex', '0')
  fireEvent.keyDown(marker('3'), { key: 'Enter' })
  expect(onSelect).toHaveBeenLastCalledWith('3')
  expect(onSelect).toHaveBeenCalledTimes(2)

  view.update([pin('1'), pin('2')], null, onSelect)
  expect(host.querySelectorAll('.am-marker')).toHaveLength(2)
  expect(host.querySelectorAll('.is-alert')).toHaveLength(0)
  view.destroy()
  host.remove()
})

test('an alert a hospital took is drawn apart and says who has it, until that changes', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const view = await createAccountMap(host, { labels: { zoomIn: '+', zoomOut: '-' }, onTilesUnavailable: vi.fn() })
  const drawn = () => host.querySelector<HTMLElement>('.am-pin')!
  view.update([pin('1', true)], null, vi.fn())
  expect(drawn()).not.toHaveClass('is-handled')
  view.update([{ ...pin('1', true), isHandled: true, note: 'BV Khác đã nhận' }], null, vi.fn())
  expect(drawn()).toHaveClass('is-alert', 'is-handled')
  expect(drawn()).toHaveTextContent('Tên 1BV Khác đã nhận')
  view.update([pin('1', true)], null, vi.fn())
  expect(drawn()).not.toHaveClass('is-handled')
  expect(drawn()).toHaveTextContent(/^Tên 1$/)
  view.destroy()
  host.remove()
})
