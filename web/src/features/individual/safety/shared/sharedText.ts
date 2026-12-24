/**
 * Texts shared by the hospital and government views of the Safety calls tab, and the role session texts of all three
 * roles, in Vietnamese only like the rest of the tab (see ../text.ts). Each view keeps its own texts in its folder; only
 * what several need is here. Times are formatted with `clockText` / `shortTime` from ../incident (vi-VN, 24 h).
 */

import type { OrganizationRole } from '../roles/roles'

export const SHARED_VI = {
  signIn: {
    title: {
      hospital: 'Đăng nhập tài khoản bệnh viện',
      government: 'Đăng nhập tài khoản cơ quan nhà nước',
    } satisfies Record<OrganizationRole, string>,
    body: {
      hospital: 'Đăng nhập bằng tài khoản InsideSync của nhân viên bệnh viện để xem các yêu cầu hỗ trợ gửi tới bệnh viện.',
      government: 'Đăng nhập bằng tài khoản InsideSync của cán bộ để xem số liệu theo khu vực.',
    } satisfies Record<OrganizationRole, string>,
  },
  membership: {
    checking: 'Đang kiểm tra tài khoản…',
    failedTitle: 'Chưa kiểm tra được tài khoản',
    failed: {
      network: 'Không kết nối được InsideSync. Hãy kiểm tra mạng rồi thử lại.',
      server: 'InsideSync đang gặp lỗi. Hãy thử lại sau ít phút.',
    },
    retry: 'Thử lại',
  },
  noRole: {
    title: {
      hospital: 'Không có quyền xem ca',
      government: 'Không có quyền xem số liệu',
    } satisfies Record<OrganizationRole, string>,
    body: {
      hospital: 'Tài khoản này không thuộc bệnh viện nào trong hệ thống. Không có ca nào được hiển thị.',
      government: 'Tài khoản này không thuộc cơ quan nào trong hệ thống. Không có số liệu nào được hiển thị.',
    } satisfies Record<OrganizationRole, string>,
    /** Clears this role only; the other roles stay signed in. */
    otherAccount: 'Đăng nhập tài khoản khác',
  },
  /** The line under the role switch when the role on screen uses the same account as another role. */
  sharedAccount: {
    note: 'Đang dùng chung một tài khoản cho nhiều vai trò.',
    useOther: 'Dùng tài khoản khác cho vai trò này',
  },
  signOut: 'Đăng xuất',
  retry: 'Thử lại',
  /** "Đang hiện dữ liệu cũ từ lúc 21:40:05." after a failed refresh. */
  staleSince: (time: string) => `Đang hiện dữ liệu cũ từ lúc ${time}.`,
  staleNever: 'Chưa tải được dữ liệu lần nào.',
  lastChecked: (time: string) => `Kiểm tra lần cuối lúc ${time}`,
  errors: {
    network: 'Không kết nối được InsideSync. Hãy kiểm tra mạng rồi thử lại.',
    server: 'InsideSync đang gặp lỗi. Hãy thử lại sau ít phút.',
    badResponse: 'InsideSync trả về dữ liệu không đọc được. Hãy thử lại sau ít phút.',
  },
} as const
