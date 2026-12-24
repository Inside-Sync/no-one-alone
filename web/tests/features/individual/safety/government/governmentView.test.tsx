import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { GovernmentView } from '@/features/individual/safety/government/GovernmentView'
import { TOKEN_KEYS } from '@/features/individual/safety/roles/roleSession'
import { SafetyPage } from '@/features/individual/safety/SafetyPage'
import { createCareApi, type CareOrganization } from '@/features/individual/safety/shared/careApi'
import { bigArea, computedDay, errorDto, hiddenArea, json, summary, total } from './governmentFixtures'

const ORG: CareOrganization = { id: 'g1', type: 'GOVERNMENT', name: '[Giả lập] Sở Y tế Thử', role: 'STAFF' }

type Route = (url: string, init?: RequestInit) => Response | Promise<Response>
let route: Route
const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(route(String(input), init)))
const summaryUrls = () => fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.includes('/care/government/summary'))

const onSignOut = vi.fn()
const onForbidden = vi.fn()

function renderView() {
  return render(
    <main className="grid sf" lang="vi">
      <GovernmentView api={createCareApi('/api', fetchMock)} token="tok" organization={ORG} onSignOut={onSignOut} onForbidden={onForbidden} />
    </main>,
  )
}

const table = (areaName: string) => within(screen.getByRole('region', { name: areaName }).querySelector('table')!)
const areaSection = (areaName: string) => screen.getByRole('region', { name: areaName })
/** Row cells' text content, row header first. */
const rowTexts = (rowHeader: HTMLElement) => Array.from(rowHeader.closest('tr')!.children).map((c) => c.textContent)

beforeEach(() => {
  fetchMock.mockClear()
  onSignOut.mockClear()
  onForbidden.mockClear()
  route = () => json(summary())
})

describe('first load', () => {
  test('asks once with no parameter, fills the picker with the returned range, latest day = dataThrough', async () => {
    renderView()
    expect(await screen.findByText('Từ 09/12/2026 tới 22/12/2026')).toBeInTheDocument()
    expect(summaryUrls()).toEqual(['/api/care/government/summary'])
    const from = screen.getByLabelText('Từ ngày') as HTMLInputElement
    const to = screen.getByLabelText('Tới ngày') as HTMLInputElement
    expect(from.value).toBe('2026-12-09')
    expect(to.value).toBe('2026-12-22')
    expect(to.max).toBe('2026-12-22')
    expect(from.max).toBe('2026-12-22')
  })

  test('the note always names the last day, today and the thresholds', async () => {
    renderView()
    expect(await screen.findByText(
      'Số liệu tới hết ngày 22/12/2026. Không có số liệu của hôm nay. Nhóm dưới 5 được ẩn. Khu vực có dưới 20 người bật tính năng không hiện số.',
    )).toBeInTheDocument()
  })

  test('never reloads by itself', async () => {
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    vi.useFakeTimers()
    try {
      act(() => { vi.advanceTimersByTime(30 * 60_000) })
    } finally {
      vi.useRealTimers()
    }
    expect(summaryUrls()).toHaveLength(1)
  })
})

describe('tables', () => {
  test('a table per shown area: caption, column and row headers, a totals row', async () => {
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    const big = table('[Giả lập] Khu vực Lớn')
    expect(areaSection('[Giả lập] Khu vực Lớn').querySelector('caption')).toHaveTextContent('[Giả lập] Khu vực Lớn: số liệu từng ngày từ 09/12/2026 tới 22/12/2026')
    expect(big.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Ngày', 'Cảnh báo', 'Cần giúp', 'Không liên lạc được', 'Đã báo bệnh viện', 'Bệnh viện đã nhận',
      'Số phút tới khi có người phản hồi (trung vị)',
    ])
    for (const h of big.getAllByRole('columnheader')) expect(h).toHaveAttribute('scope', 'col')
    expect(rowTexts(big.getByRole('rowheader', { name: '21/12/2026' }))).toEqual(['21/12/2026', '1.234', '7', '5', '6', '5', '4,5'])
    // 0 is shown as 0.
    expect(rowTexts(big.getByRole('rowheader', { name: '22/12/2026' }))).toEqual(['22/12/2026', '12', '0', '12', '6', '5', '4,5'])
    expect(big.getByRole('rowheader', { name: '21/12/2026' })).toHaveAttribute('scope', 'row')
    const totals = big.getByRole('rowheader', { name: 'Tổng kỳ' }).closest('tr')!
    expect(totals.parentElement!.tagName).toBe('TFOOT')
    expect(Array.from(totals.children).map((c) => c.textContent)).toEqual(['Tổng kỳ', '1.246', '7', '17', '12', '10', 'Không có tổng cho cột này'])
  })

  test('a hidden cell and "—" look different and are read out in words', async () => {
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    const small = table('[Giả lập] Khu vực Nhỏ')
    const hiddenRow = small.getByRole('rowheader', { name: '21/12/2026' }).closest('tr')!
    const alerted = hiddenRow.children[1] as HTMLElement
    expect(within(alerted).getByText('Đã ẩn')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('< 5')
    expect(alerted).toHaveAttribute('data-kind', 'suppressed')
    // 0 next to hidden cells is still 0.
    expect(hiddenRow.children[4]).toHaveTextContent('0')

    const pendingRow = small.getByRole('rowheader', { name: '22/12/2026' }).closest('tr')!
    for (const cell of Array.from(pendingRow.querySelectorAll('td'))) {
      expect(cell).toHaveAttribute('data-kind', 'notComputed')
      expect(within(cell).getByText('—')).toHaveAttribute('aria-hidden', 'true')
      expect(within(cell).getByText('Chưa có số liệu')).toHaveClass('sf-sr')
    }
    const totals = small.getByRole('rowheader', { name: 'Tổng kỳ' }).closest('tr')!
    expect(Array.from(totals.querySelectorAll('td')).slice(0, 5).map((c) => c.textContent)).toEqual(Array(5).fill('ít nhất 0'))
  })

  test('totals are the backend\'s, never summed from the cells', async () => {
    const area = {
      ...bigArea(),
      days: [computedDay('2026-12-21', { alerted: 3 }), computedDay('2026-12-22', { alerted: 4 })],
      totals: { ...bigArea().totals, alerted: total(99, true) },
    }
    route = () => json(summary({ areas: [area] }))
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    const big = table('[Giả lập] Khu vực Lớn')
    const totals = big.getByRole('rowheader', { name: 'Tổng kỳ' }).closest('tr')!
    expect(totals.children[1]).toHaveTextContent('ít nhất 99')
    // The alerted total is the backend's 99, not 3 + 4.
    expect(totals.children[1]!.textContent).not.toContain('7')
  })

  test('a hidden area: one line, no table, no figures (even if the backend sent some)', async () => {
    const leaky = { ...bigArea(), areaId: 'a-leak', areaName: '[Giả lập] Khu vực Lộ', hidden: true, hiddenReason: 'FEW_ENROLLED' }
    route = () => json(summary({ areas: [hiddenArea(), leaky] }))
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    for (const name of ['[Giả lập] Khu vực Ẩn', '[Giả lập] Khu vực Lộ']) {
      const section = areaSection(name)
      expect(section.querySelector('table')).toBeNull()
      expect(section).toHaveTextContent('Không đủ dữ liệu để hiển thị')
      expect(section).toHaveTextContent('Khu vực có dưới 20 người bật tính năng.')
      expect(section.querySelectorAll('td, th')).toHaveLength(0)
    }
    expect(screen.queryByText('1.234')).toBeNull()
  })

  test('no areas: said plainly', async () => {
    route = () => json(summary({ areas: [] }))
    renderView()
    expect(await screen.findByRole('heading', { name: 'Chưa có khu vực nào' })).toBeInTheDocument()
    expect(screen.getByText(/chưa được giao khu vực nào/)).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  test('synthetic: the band shows; real data: no band', async () => {
    route = () => json(summary({ synthetic: true }))
    const { unmount } = renderView()
    const band = await screen.findByRole('note')
    expect(band).toHaveTextContent('DỮ LIỆU GIẢ LẬP để xem thử giao diện. Không phải số liệu thật.')
    unmount()
    route = () => json(summary())
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    expect(screen.queryByText('DỮ LIỆU GIẢ LẬP')).toBeNull()
  })
})

describe('range', () => {
  const pick = (from: string, to: string) => {
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: from } })
    fireEvent.change(screen.getByLabelText('Tới ngày'), { target: { value: to } })
    fireEvent.click(screen.getByRole('button', { name: 'Xem số liệu' }))
  }

  test('a new range sends exactly from and to; typing alone sends nothing', async () => {
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-01' } })
    expect(summaryUrls()).toHaveLength(1)
    route = () => json(summary({ from: '2026-12-01', to: '2026-12-15' }))
    pick('2026-12-01', '2026-12-15')
    expect(await screen.findByText('Từ 01/12/2026 tới 15/12/2026')).toBeInTheDocument()
    expect(summaryUrls()).toEqual(['/api/care/government/summary', '/api/care/government/summary?from=2026-12-01&to=2026-12-15'])
  })

  test('a range the backend would refuse is not sent', async () => {
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    pick('2026-11-01', '2026-12-22')
    expect(screen.getByRole('alert')).toHaveTextContent('Chỉ xem được tối đa 31 ngày một lần.')
    pick('2026-12-10', '2026-12-23')
    expect(screen.getByRole('alert')).toHaveTextContent('Ngày kết thúc không được muộn hơn ngày có số liệu gần nhất.')
    pick('2026-12-10', '2026-12-09')
    expect(screen.getByRole('alert')).toHaveTextContent('Ngày bắt đầu phải trước hoặc trùng ngày kết thúc.')
    expect(screen.getByLabelText('Từ ngày')).toHaveAttribute('aria-invalid', 'true')
    expect(summaryUrls()).toHaveLength(1)
  })

  test('a slow answer for an old range never replaces a newer one', async () => {
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    let releaseOld: (r: Response) => void = () => {}
    route = (url) => {
      if (url.includes('from=2026-12-01')) return new Promise<Response>((resolve) => { releaseOld = resolve })
      return json(summary({ from: '2026-12-05', to: '2026-12-20', areas: [{ ...bigArea(), areaName: 'Khu vực Mới' }] }))
    }
    pick('2026-12-01', '2026-12-10')
    expect(await screen.findByText('Đang tải số liệu từ 01/12/2026 tới 10/12/2026…')).toBeInTheDocument()
    // While loading, the old range's tables are gone (no figures under the wrong range).
    expect(screen.queryByRole('table')).toBeNull()
    pick('2026-12-05', '2026-12-20')
    expect(await screen.findByText('Từ 05/12/2026 tới 20/12/2026')).toBeInTheDocument()
    await act(async () => {
      releaseOld(json(summary({ from: '2026-12-01', to: '2026-12-10', areas: [{ ...bigArea(), areaName: 'Khu vực Cũ' }] })))
    })
    expect(screen.getByText('Từ 05/12/2026 tới 20/12/2026')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Khu vực Mới' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Khu vực Cũ' })).toBeNull()
  })

  test('"14 ngày gần nhất" asks for the default again (no parameter)', async () => {
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    route = () => json(summary({ from: '2026-12-01', to: '2026-12-15' }))
    pick('2026-12-01', '2026-12-15')
    await screen.findByText('Từ 01/12/2026 tới 15/12/2026')
    route = () => json(summary())
    fireEvent.click(screen.getByRole('button', { name: '14 ngày gần nhất' }))
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    expect(summaryUrls().at(-1)).toBe('/api/care/government/summary')
    expect((screen.getByLabelText('Từ ngày') as HTMLInputElement).value).toBe('2026-12-09')
  })
})

describe('errors', () => {
  test('a malformed answer is an error, never zeros; retry loads', async () => {
    route = () => json(summary({ areas: [{ ...bigArea(), totals: null }] }))
    renderView()
    expect(await screen.findByRole('alert')).toHaveTextContent('InsideSync trả về dữ liệu không đọc được.')
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText('0')).toBeNull()
    route = () => json(summary())
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('Từ 09/12/2026 tới 22/12/2026')).toBeInTheDocument()
    expect(summaryUrls()).toEqual(['/api/care/government/summary', '/api/care/government/summary'])
  })

  test('network failure: says so', async () => {
    route = () => { throw new TypeError('offline') }
    renderView()
    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được InsideSync')
  })

  test('400 INVALID_INPUT: the range was refused', async () => {
    route = () => errorDto(400, 'INVALID_INPUT')
    renderView()
    expect(await screen.findByRole('alert')).toHaveTextContent('InsideSync không nhận khoảng ngày này.')
  })

  test('401: the session ends as expired', async () => {
    route = () => errorDto(401, null)
    renderView()
    await vi.waitFor(() => expect(onSignOut).toHaveBeenCalledWith(true))
    expect(onForbidden).not.toHaveBeenCalled()
  })

  test('403 NOT_ORGANIZATION_MEMBER: onForbidden, not a sign-out', async () => {
    route = () => errorDto(403, 'NOT_ORGANIZATION_MEMBER')
    renderView()
    await vi.waitFor(() => expect(onForbidden).toHaveBeenCalledTimes(1))
    expect(onSignOut).not.toHaveBeenCalled()
  })

  test('sign out button', async () => {
    renderView()
    await screen.findByText('Từ 09/12/2026 tới 22/12/2026')
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    expect(onSignOut).toHaveBeenCalledWith(false)
  })
})

describe('in the page', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_INSIDESYNC_API_URL', '/insidesync-api')
    vi.stubGlobal('fetch', fetchMock)
    sessionStorage.clear()
    sessionStorage.setItem(TOKEN_KEYS.government, 'tok')
    window.history.replaceState(null, '', '/safety-call?view=government')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/')
  })
  const me = { userId: 'u1', displayName: 'Cán bộ', organizations: [{ id: 'g1', type: 'GOVERNMENT', name: ORG.name, role: 'STAFF' }] }

  test('a member sees the figures, in Vietnamese', async () => {
    route = (url) => (url.endsWith('/care/me') ? json(me) : json(summary({ synthetic: true })))
    render(<SafetyPage />)
    expect(await screen.findByRole('heading', { name: 'Số liệu theo khu vực' })).toBeInTheDocument()
    expect(await screen.findByText('Từ 09/12/2026 tới 22/12/2026')).toBeInTheDocument()
    expect(document.querySelector('main[data-page="safety"]')).toHaveAttribute('lang', 'vi')
    expect(summaryUrls()).toEqual(['/insidesync-api/care/government/summary'])
  })

  test('403 NOT_ORGANIZATION_MEMBER on the figures -> NoRoleCard', async () => {
    route = (url) => (url.endsWith('/care/me') ? json(me) : errorDto(403, 'NOT_ORGANIZATION_MEMBER'))
    render(<SafetyPage />)
    expect(await screen.findByText('Tài khoản này không thuộc cơ quan nào trong hệ thống. Không có số liệu nào được hiển thị.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Số liệu theo khu vực' })).toBeNull()
    expect(sessionStorage.getItem(TOKEN_KEYS.government)).toBe('tok')
  })

  test('401 on the figures -> sign-in form, session expired', async () => {
    route = (url) => (url.endsWith('/care/me') ? json(me) : errorDto(401, null))
    render(<SafetyPage />)
    expect(await screen.findByText('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')).toBeInTheDocument()
    expect(sessionStorage.getItem(TOKEN_KEYS.government)).toBeNull()
  })
})

test('the view text has no "bệnh nhân" and no emoji', async () => {
  const { GOV_VI } = await import('@/features/individual/safety/government/governmentText')
  const all = JSON.stringify(GOV_VI, (_k, v: unknown) => (typeof v === 'function' ? String((v as (...a: unknown[]) => unknown)('22/12/2026', 5, 20)) : v))
  expect(all).not.toMatch(/bệnh nhân/i)
  expect(all).not.toMatch(/\p{Extended_Pictographic}/u)
})
