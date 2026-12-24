/** Texts of the map of connected accounts, in Vietnamese only like the rest of the hospital view. */

import type { HospitalScreen } from './screen'

export const ACCOUNT_MAP_VI = {
  screens: {
    label: 'Màn hình của bệnh viện',
    name: { cases: 'Danh sách ca', map: 'Bản đồ' } satisfies Record<HospitalScreen, string>,
    waiting: (n: number) => `${n} chờ nhận`,
  },
  title: 'Bản đồ tài khoản đã kết nối',
  mapLabel: 'Bản đồ các tài khoản đã kết nối',
  noMap: 'Chưa cấu hình bản đồ VietMap. Danh sách tài khoản vẫn dùng được.',
  sample: 'Người có nhãn "Tài khoản thật" lấy từ máy chủ và chỉ hiện đỏ khi ca đã được gửi tới bệnh viện. Những người còn lại là dữ liệu mẫu, không có ca để nhận.',
  real: 'Tài khoản thật',
  realFailed: 'Chưa tải được tài khoản thật. Trang đang tự thử lại, đừng dựa vào bản đồ lúc này.',
  noPosition: 'Chưa có vị trí nên không hiện trên bản đồ',
  alertCount: (n: number) => (n === 0 ? 'Không có cảnh báo' : `${n} người đang có cảnh báo`),
  connectedCount: (n: number) => `${n} tài khoản đã kết nối`,
  legend: 'Chú thích bản đồ',
  status: { ok: 'Bình thường', alert: 'Có cảnh báo', handled: 'Đã có bệnh viện nhận' },
  request: {
    group: (name: string) => `Ca của ${name}`,
    taken: (hospital: string, time: string | null) => `${hospital} đã nhận ca${time ? ` lúc ${time}` : ''}. Không cần cử thêm xe.`,
    noHospital: 'Yêu cầu này đã kết thúc mà chưa bệnh viện nào nhận, nên không nhận ở đây được nữa. Người nhà đã được nhắc gọi 115 và có thể bấm báo bệnh viện lại.',
    notHere: 'Ca này không có trong danh sách của bệnh viện bạn nên không nhận được ở đây.',
    checking: 'Đang tải thông tin ca…',
    open: 'Xem địa chỉ, số điện thoại',
    /** Beside the name on the map. */
    pinTaken: (hospital: string) => `${hospital} đã nhận`,
  },
  list: 'Tài khoản đã kết nối',
  person: (age: number | null, area: string | null) => [age === null ? null : `${age} tuổi`, area].filter(Boolean).join(', '),
  heartRate: (bpm: number) => `${bpm} nhịp/phút`,
  since: (elapsed: string) => `Báo ${elapsed}`,
  /** What a marker says to a screen reader and on hover. */
  marker: (name: string, status: string) => `${name}: ${status}`,
  simulate: 'Thử cảnh báo',
  clear: 'Tắt cảnh báo',
  newAlert: (name: string, area: string | null) => `Cảnh báo mới: ${area ? `${name}, ${area}` : name}.`,
  cleared: (name: string) => `Đã tắt cảnh báo của ${name}.`,
} as const
