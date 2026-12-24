/**
 * Every text of the Safety calls tab, in Vietnamese only (owner decision): the tab, its title and context bar and the
 * page read in Vietnamese whatever language the rest of the site is in, so they are not in the en/ar i18n files. The
 * wording follows the InsideSync mobile app (`safetyCall.json`, vi-VN): "Vòng sức khỏe", "Cần giúp", "Gọi 115".
 * The page root and the tab label carry `lang="vi"`; dates and numbers use `SAFETY_LOCALE`.
 */

import type { SafetyRole } from './roles/roles'
import type { HelperAnswer, IncidentOutcome, IncidentStatus, TriggerKind } from './types'

export const SAFETY_LANG = 'vi'
export const SAFETY_LOCALE = 'vi-VN'

/** Vietnam's emergency ambulance number. */
export const EMERGENCY_NUMBER = '115'

export const VI = {
  shell: {
    title: 'Cuộc gọi an toàn',
    /** Above the page title, the same for the three roles. */
    banner: 'Kết nối trực tiếp với InsideSync',
    sub: 'Người thân, bệnh viện và cơ quan nhà nước cùng theo dõi một luồng cảnh báo',
    initials: 'IS',
    /** Avatar colour of the header: the alert red of the Night alert page. */
    color: '#c0392b',
    facts: [
      ['Nguồn', 'ứng dụng InsideSync'],
      ['Cấp cứu', EMERGENCY_NUMBER],
    ] as const,
    themeDark: 'Chuyển sang nền tối',
    themeLight: 'Chuyển sang nền sáng',
  },
  signIn: {
    title: 'Đăng nhập InsideSync',
    body: 'Đăng nhập bằng tài khoản InsideSync của bạn để xem cảnh báo khi người thân trong Vòng sức khỏe cần giúp.',
    email: 'Email',
    password: 'Mật khẩu',
    submit: 'Đăng nhập',
    submitting: 'Đang đăng nhập…',
    note: 'Phiên đăng nhập chỉ giữ trong thẻ trình duyệt này và mất khi bạn đóng thẻ.',
    missing: 'Hãy nhập email và mật khẩu.',
    errors: {
      unauthorized: 'Email hoặc mật khẩu chưa đúng.',
      expired: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
      network: 'Không kết nối được InsideSync. Hãy kiểm tra mạng rồi thử lại.',
      server: 'InsideSync đang gặp lỗi. Hãy thử lại sau ít phút.',
    },
  },
  signOut: 'Đăng xuất',
  /** The role switch at the top of the page (roles/RoleSwitch). */
  roles: {
    groupLabel: 'Xem với vai trò',
    label: {
      family: 'Người thân',
      hospital: 'Bệnh viện',
      government: 'Cơ quan nhà nước',
    } satisfies Record<SafetyRole, string>,
    /** Read out after a switch. */
    current: (role: string) => `Đang xem với vai trò ${role}`,
  },
  watch: {
    checking: 'Đang kiểm tra…',
    lastChecked: (time: string) => `Kiểm tra lần cuối lúc ${time}`,
    openCount: (n: number) => `Cảnh báo đang mở: ${n}`,
    emptyTitle: 'Chưa có cảnh báo nào được gửi cho bạn',
    emptyBody: 'Trang này đang theo dõi và tự kiểm tra lại mỗi 5 giây. Khi người thân trong Vòng sức khỏe cần giúp và bạn được báo, cảnh báo sẽ hiện ở đây.',
    staleTitle: 'Không kết nối được InsideSync',
    staleSince: (time: string) => `Đang hiện dữ liệu cũ từ lúc ${time}. Đang thử lại…`,
    staleNever: 'Chưa tải được dữ liệu lần nào. Đang thử lại…',
  },
  incident: {
    fallbackName: 'Người thân của bạn',
    alertTag: 'Cần giúp',
    status: {
      ALERTED: 'Chưa có ai nhận',
      ACKNOWLEDGED: 'Đã có người đang tới',
      ON_SCENE: 'Đã có người ở đó',
      other: 'Đang mở',
    } satisfies Record<'ALERTED' | 'ACKNOWLEDGED' | 'ON_SCENE' | 'other', string>,
    trigger: {
      HEART_RATE_HIGH: 'Nhịp tim cao bất thường',
      HEART_RATE_LOW: 'Nhịp tim thấp bất thường',
      unknown: 'Chưa rõ lý do báo',
    } satisfies Record<TriggerKind | 'unknown', string>,
    reason: {
      RED_FLAG: 'Báo có dấu hiệu nguy hiểm trong cuộc gọi',
      HELP_REQUESTED: 'Người đeo báo cần giúp',
      NO_ANSWER: 'Không nghe máy',
      UNDETERMINED: 'Cuộc gọi chưa xác nhận được là ổn',
      UNREACHABLE: 'Không gọi được tới điện thoại',
      USER_OK: 'Đã trả lời là ổn',
      unknown: 'Vòng sức khỏe được báo sau một cảnh báo nhịp tim',
    } satisfies Record<IncidentOutcome | 'unknown', string>,
    alertedAt: (time: string) => `Báo lúc ${time}`,
    detectedAt: (time: string) => `Phát hiện lúc ${time}`,
    noTime: 'Chưa rõ thời điểm',
  },
  elapsed: {
    now: 'vừa xong',
    minutes: (m: number) => `${m} phút trước`,
    hours: (h: number, m: number) => (m === 0 ? `${h} giờ trước` : `${h} giờ ${m} phút trước`),
    days: (d: number) => `${d} ngày trước`,
  },
  steps: {
    label: 'Các bước',
    trigger: 'Cảnh báo nhịp tim',
    /** No heart alert on record: the wearer pressed "Cần giúp" (no call either), or a cause this web does not know. */
    helpPressed: 'Người đeo tự báo cần giúp',
    triggerUnknown: 'Cảnh báo',
    call: 'Cuộc gọi AI',
    alerted: 'Đã báo Vòng sức khỏe',
    onTheWay: 'Có người đang tới',
    onScene: 'Có người ở đó',
    resolved: 'Đã kiểm tra, mọi việc ổn',
    waiting: 'đang chờ',
    callDetail: {
      RED_FLAG: 'có dấu hiệu nguy hiểm',
      HELP_REQUESTED: 'cần giúp',
      NO_ANSWER: 'không nghe máy',
      UNDETERMINED: 'chưa xác nhận được',
      UNREACHABLE: 'không gọi được',
      USER_OK: 'trả lời là ổn',
    } satisfies Record<IncidentOutcome, string>,
  },
  place: {
    title: 'Vị trí',
    address: 'Địa chỉ nhà',
    home: 'Vị trí nhà',
    last: 'Vị trí gần nhất của điện thoại',
    lastMeta: (age: string, accuracyM: number | null) => (accuracyM === null ? `cập nhật ${age}` : `cập nhật ${age}, sai số khoảng ${accuracyM} m`),
    openMaps: 'Mở trong Google Maps',
    notShared: 'Không có vị trí được chia sẻ',
    mapLabel: (name: string) => `Bản đồ vị trí của ${name}`,
  },
  answer: {
    label: {
      ON_MY_WAY: 'Tôi đang tới',
      ARRIVED: 'Tôi đã tới nơi',
      CANNOT: 'Tôi không tới được',
      RESOLVED: 'Đã kiểm tra, mọi việc ổn',
    } satisfies Record<HelperAnswer, string>,
    mine: {
      ON_MY_WAY: 'Bạn đã báo: đang tới',
      ARRIVED: 'Bạn đã báo: đã tới nơi',
      CANNOT: 'Bạn đã báo: không tới được',
      RESOLVED: 'Bạn đã báo: đã kiểm tra, mọi việc ổn',
    } satisfies Record<HelperAnswer, string>,
    groupLabel: 'Trả lời cảnh báo',
    sending: 'Đang gửi…',
    failed: 'Chưa gửi được. Hãy bấm lại.',
    retry: 'Thử lại',
    stillOpen: 'Đã lưu câu trả lời của bạn, nhưng cảnh báo vẫn đang mở.',
    confirmTitle: 'Đóng cảnh báo cho mọi người?',
    confirmBody: (name: string) => `Chỉ bấm khi bạn đã kiểm tra và ${name} ổn. Cảnh báo sẽ đóng cho cả Vòng sức khỏe.`,
    confirmYes: 'Đóng cảnh báo',
    confirmNo: 'Chưa, để mở',
    call: `Gọi ${EMERGENCY_NUMBER}`,
    callHint: 'Gọi cấp cứu nếu nguy cấp',
  },
  closed: {
    tag: 'Đã đóng',
    closedAt: (time: string) => `Cảnh báo này đã đóng lúc ${time}.`,
    byMe: (time: string) => `Bạn đã đóng cảnh báo này lúc ${time}. Cảnh báo đã đóng cho cả Vòng sức khỏe.`,
    dismiss: 'Ẩn',
    dismissLabel: (name: string) => `Ẩn cảnh báo đã đóng của ${name}`,
  },
  announce: {
    newAlert: (name: string, reason: string) => `Cảnh báo mới: ${name}. ${reason}.`,
    sent: (answer: string) => `Đã gửi: ${answer}.`,
    closed: (name: string) => `Cảnh báo của ${name} đã đóng.`,
    stale: 'Mất kết nối với InsideSync. Đang thử lại.',
    back: 'Đã kết nối lại với InsideSync.',
  },
} as const

/** Status pill text for an incident status. */
export const statusText = (s: IncidentStatus | null): string =>
  s === 'ALERTED' || s === 'ACKNOWLEDGED' || s === 'ON_SCENE' ? VI.incident.status[s] : VI.incident.status.other
