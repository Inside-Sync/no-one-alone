/**
 * Texts of the government view (plan section 7.4), in Vietnamese only like the rest of the Safety calls tab. No emoji.
 * A symbol on screen ("—") always comes with words for screen readers.
 */

import type { DayField } from './governmentTypes'
import { MAX_RANGE_DAYS, type RangeProblem } from './range'

export const GOV_VI = {
  title: 'Số liệu theo khu vực',
  /** The note under the title. Thresholds come from the response (5 and 20 today). */
  note: (dataThrough: string | null, suppressedBelow: number, minEnrolled: number) =>
    `${dataThrough === null ? '' : `Số liệu tới hết ngày ${dataThrough}. `}Không có số liệu của hôm nay. ` +
    `Nhóm dưới ${suppressedBelow} được ẩn. Khu vực có dưới ${minEnrolled} người bật tính năng không hiện số.`,
  synthetic: {
    title: 'DỮ LIỆU GIẢ LẬP',
    body: 'để xem thử giao diện. Không phải số liệu thật.',
  },
  rangeShown: (from: string, to: string) => `Từ ${from} tới ${to}`,
  columns: {
    date: 'Ngày',
    alerted: 'Cảnh báo',
    needHelp: 'Cần giúp',
    unreachable: 'Không liên lạc được',
    hospitalRequested: 'Đã báo bệnh viện',
    hospitalAccepted: 'Bệnh viện đã nhận',
    medianMinutesToFirstResponder: 'Số phút tới khi có người phản hồi (trung vị)',
  } satisfies Record<DayField | 'date', string>,
  caption: (area: string, from: string, to: string) => `${area}: số liệu từng ngày từ ${from} tới ${to}, dòng cuối là tổng kỳ`,
  totalRow: 'Tổng kỳ',
  /** The median has no period total. */
  noTotal: 'Không có tổng cho cột này',
  noDays: 'Không có ngày nào trong khoảng này.',
  cell: {
    /** Never "< 5": a large cell is hidden too when showing it would reveal a small one next to it. */
    suppressed: 'Đã ẩn',
    /** A hidden median: never "< 5", which would read as minutes. */
    medianHidden: 'Không đủ ca',
    medianHiddenSpoken: 'Không đủ số ca để hiện trung vị',
    notComputed: '—',
    notComputedSpoken: 'Chưa có số liệu',
    atLeast: (n: string) => `ít nhất ${n}`,
  },
  legend: {
    label: 'Cách đọc bảng',
    suppressed: (below: number) => `Ô này hoặc ô liên quan có nhóm dưới ${below}, ẩn để không lộ ai.`,
    notComputed: 'Chưa có số liệu (ngày chưa được tính).',
    atLeast: 'Tổng của các ô đang hiện; trong kỳ có ô bị ẩn hoặc chưa có số liệu.',
  },
  hiddenArea: 'Không đủ dữ liệu để hiển thị',
  hiddenReason: {
    FEW_ENROLLED: (minEnrolled: number) => `Khu vực có dưới ${minEnrolled} người bật tính năng.`,
  },
  noAreas: {
    title: 'Chưa có khu vực nào',
    body: 'Cơ quan của bạn chưa được giao khu vực nào trong hệ thống, nên chưa có số liệu để hiển thị.',
  },
  loading: 'Đang tải số liệu…',
  loadingRange: (from: string, to: string) => `Đang tải số liệu từ ${from} tới ${to}…`,
  loaded: (from: string, to: string) => `Đã tải số liệu từ ${from} tới ${to}.`,
  loadFailedTitle: 'Chưa tải được số liệu',
  badRange: 'InsideSync không nhận khoảng ngày này. Hãy chọn tối đa 31 ngày, kết thúc không muộn hơn hôm qua.',
  picker: {
    legend: 'Khoảng ngày',
    from: 'Từ ngày',
    to: 'Tới ngày',
    hint: (latest: string) => `Tối đa ${MAX_RANGE_DAYS} ngày, tới hết ngày ${latest}.`,
    submit: 'Xem số liệu',
    reset: '14 ngày gần nhất',
    problem: {
      missing: 'Hãy chọn đủ ngày bắt đầu và ngày kết thúc.',
      order: 'Ngày bắt đầu phải trước hoặc trùng ngày kết thúc.',
      tooLate: 'Ngày kết thúc không được muộn hơn ngày có số liệu gần nhất.',
      tooLong: `Chỉ xem được tối đa ${MAX_RANGE_DAYS} ngày một lần.`,
    } satisfies Record<RangeProblem, string>,
  },
} as const
