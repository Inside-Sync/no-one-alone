/**
 * Vietnamese texts of the family view added in phase 2 (plan section 7.2): who else is coming, the hospital request,
 * the 115 prompts and why an alert closed. Kept apart from `text.ts`. The wearer is called by name or "người cần
 * giúp", never "bệnh nhân". No emoji.
 */

import type {
  CannotRequestReason, CloseReason, HospitalCancelReason, MyResponse, NoHospitalReason, Prompt115Reason,
} from '../types'

export const MEDICAL_VI = {
  helpers: {
    title: 'Người trong Vòng sức khỏe',
    me: 'Bạn',
    someone: 'Một người trong Vòng sức khỏe',
    response: {
      ARRIVED: 'Đã tới',
      ON_MY_WAY: 'Đang tới',
      CANNOT: 'Không tới được',
      RESOLVED: 'Đã kiểm tra, ổn',
      NONE: 'Chưa trả lời',
    } satisfies Record<MyResponse, string>,
    /** A response this web does not know: never read as "fine". */
    unknown: 'Chưa rõ',
    nobodyComing: 'Chưa có ai đang tới.',
    at: (time: string) => `lúc ${time}`,
  },
  hospital: {
    title: 'Bệnh viện',
    request: 'Báo bệnh viện',
    cancel: 'Huỷ yêu cầu bệnh viện',
    sending: 'Đang gửi…',
    confirmTitle: 'Báo bệnh viện?',
    confirmBody: (name: string) =>
      `Gửi yêu cầu tới các bệnh viện trong khu vực? Bệnh viện nhận ca sẽ thấy tên, địa chỉ và số điện thoại của ${name}, cùng tên và số điện thoại của người đã tới nơi.`,
    confirmYes: 'Gửi yêu cầu',
    confirmNo: 'Chưa gửi',
    status: {
      REQUESTED: 'Đã gửi yêu cầu. Đang chờ bệnh viện nhận.',
      ACCEPTED: (hospital: string, time: string) => `${hospital} đã nhận lúc ${time}. Xe chưa xuất phát.`,
      DISPATCHED: (hospital: string, time: string) => `Xe của ${hospital} đã xuất phát lúc ${time}.`,
      ARRIVED: (hospital: string, time: string) => `Xe của ${hospital} đã tới lúc ${time}.`,
    },
    /** A status this web does not know (newer backend): neutral, and points to 115. */
    unknownStatus: 'Chưa rõ tình trạng yêu cầu bệnh viện. Nếu nguy cấp, hãy gọi 115.',
    someHospital: 'Bệnh viện',
    unknownTime: 'chưa rõ giờ',
    noHospital: {
      NO_AREA: (name: string) => `${name} chưa có địa chỉ theo tỉnh, thành nên không gửi được tới bệnh viện. Hãy gọi 115 ngay.`,
      NO_HOSPITAL_IN_AREA: () => 'Chưa có bệnh viện nào trong khu vực dùng hệ thống. Hãy gọi 115 ngay.',
      ALL_DECLINED: () => 'Không bệnh viện nào nhận. Hãy gọi 115 ngay.',
      EXPIRED: () => 'Không bệnh viện nào nhận. Hãy gọi 115 ngay.',
      WITHDRAWN: () => 'Bệnh viện đã rút khỏi ca. Hãy gọi 115 ngay nếu cần.',
    } satisfies Record<NoHospitalReason, (name: string) => string>,
    noHospitalUnknown: 'Không bệnh viện nào nhận. Hãy gọi 115 ngay.',
    cannotRequest: {
      NOT_CONSENTED: (name: string) => `${name} chưa đồng ý chia sẻ với bệnh viện. Nếu nguy cấp, hãy gọi 115.`,
      NOT_ON_SCENE: () => 'Đã có người đang tới. Người đã tới nơi mới báo được bệnh viện. Nếu nguy cấp, hãy gọi 115.',
      ALREADY_OPEN: () => 'Đã có một yêu cầu bệnh viện đang mở.',
      LIMIT_REACHED: () => 'Đã gửi yêu cầu đủ số lần. Hãy gọi 115.',
      INCIDENT_CLOSED: () => 'Cảnh báo đã đóng, không báo bệnh viện được nữa.',
    } satisfies Record<CannotRequestReason, (name: string) => string>,
    /** No reason, or one this web does not know. */
    cannotRequestOther: 'Lúc này chưa báo được bệnh viện. Nếu nguy cấp, hãy gọi 115.',
    milestones: 'Các mốc giờ',
    requestedAt: 'Gửi yêu cầu',
    acceptedAt: 'Bệnh viện nhận',
    dispatchedAt: 'Xe xuất phát',
    arrivedAt: 'Xe tới nơi',
    area: (area: string) => `Khu vực: ${area}`,
    callHospital: (hospital: string) => `Gọi ${hospital}`,
    cancelTitle: 'Huỷ yêu cầu bệnh viện?',
    cancelBodyHeld: (hospital: string) => `${hospital} đang xử lý ca này. Huỷ yêu cầu sẽ huỷ xe của bệnh viện. Bạn chắc chứ?`,
    cancelBodyWaiting: 'Yêu cầu đang chờ bệnh viện nhận. Huỷ thì không bệnh viện nào nhận ca này nữa. Bạn chắc chứ?',
    cancelReasonLabel: 'Vì sao huỷ?',
    cancelReason: {
      EMERGENCY_115_ARRIVED: 'Xe 115 đã tới',
      NOT_NEEDED: 'Không cần nữa',
      OTHER: 'Lý do khác',
    } satisfies Record<HospitalCancelReason, string>,
    cancelYes: (reason: string) => `Huỷ yêu cầu: ${reason}`,
    cancelNo: 'Không huỷ',
  },
  action: {
    /** No answer in time: it may have reached InsideSync. */
    unconfirmed: 'Chưa xác nhận được với InsideSync. Yêu cầu có thể đã tới. Đang kiểm tra lại…',
    rechecked: 'Đã kiểm tra lại với InsideSync. Trạng thái bên dưới là mới nhất.',
    failed: 'InsideSync báo lỗi khi nhận yêu cầu. Trạng thái bên dưới là mới nhất; hãy thử lại nếu cần.',
    notConsented: (name: string) => `${name} chưa đồng ý chia sẻ với bệnh viện. Nếu nguy cấp, hãy gọi 115.`,
    rejected: 'InsideSync không nhận yêu cầu này. Trạng thái bên dưới là mới nhất.',
    notFound: 'Bạn không còn được báo về cảnh báo này.',
    answerUnconfirmed: 'Chưa xác nhận được câu trả lời của bạn với InsideSync. Có thể đã gửi tới. Đang kiểm tra lại…',
  },
  prompt115: {
    NO_ACCEPT_YET: () => 'Chưa bệnh viện nào nhận. Hãy gọi 115 ngay. Yêu cầu vẫn đang mở.',
    NO_HOSPITAL: () => 'Không bệnh viện nào nhận. Hãy gọi 115 ngay.',
    HOSPITAL_WITHDREW: (hospital: string) => `${hospital} đã rút khỏi ca. Hãy gọi 115 ngay nếu cần.`,
    DISPATCH_LATE: (hospital: string) => `${hospital} đã nhận nhưng xe chưa xuất phát. Hãy gọi 115 nếu nguy cấp.`,
  } satisfies Record<Prompt115Reason, (hospital: string) => string>,
  /** prompt115 with a reason this web does not know. */
  prompt115Other: 'Hãy gọi 115 ngay nếu nguy cấp.',
  emergency: {
    called: (time: string) => `Đã có người bấm gọi 115 lúc ${time}. Hệ thống không biết cuộc gọi có thành công hay không.`,
    notRecorded: 'Chưa ghi lại được trên InsideSync là bạn đã bấm gọi 115. Cuộc gọi trên điện thoại không bị ảnh hưởng.',
  },
  wearer: {
    saysOk: (name: string, time: string) =>
      `${name} vừa báo là đã ổn lúc ${time}. Cảnh báo vẫn mở: người đã tới nơi hoặc bệnh viện sẽ quyết định.`,
    call: (name: string) => `Gọi ${name}`,
  },
  resolve: {
    notAllowed: 'Đã có người tới nơi. Người đó sẽ xác nhận khi mọi việc ổn.',
    heldTitle: 'Đóng cảnh báo và huỷ bệnh viện?',
    heldBody: (hospital: string) => `${hospital} đang xử lý ca này. Đóng cảnh báo sẽ huỷ xe của bệnh viện. Bạn chắc chứ?`,
    waitingBody: 'Yêu cầu bệnh viện đang mở. Đóng cảnh báo sẽ huỷ yêu cầu này. Bạn chắc chứ?',
    unknownBody: 'Có thể bệnh viện đang xử lý ca này. Đóng cảnh báo sẽ huỷ yêu cầu bệnh viện nếu có. Bạn chắc chứ?',
    yes: 'Đóng cảnh báo, huỷ bệnh viện',
    no: 'Chưa, để mở',
  },
  closed: {
    reason: {
      USER_OK: (name: string, time: string) => `${name} đã trả lời là ổn trong cuộc gọi kiểm tra. Cảnh báo đã đóng lúc ${time}.`,
      USER_OK_LATE: (name: string, time: string) => `${name} đã báo là ổn sau khi Vòng sức khỏe được báo. Cảnh báo đã đóng lúc ${time}.`,
      HELPER_RESOLVED: (_name: string, time: string) => `Một người trong Vòng sức khỏe đã kiểm tra và đóng cảnh báo lúc ${time}.`,
      HOSPITAL_HANDLED: (_name: string, time: string) => `Bệnh viện đã đóng ca lúc ${time}.`,
      EXPIRED: (_name: string, time: string) => `Cảnh báo đã tự đóng lúc ${time} vì mở quá lâu.`,
    } satisfies Record<CloseReason, (name: string, time: string) => string>,
    helperResolvedBy: (helper: string, time: string) => `${helper} đã kiểm tra và đóng cảnh báo lúc ${time}.`,
    hospitalHandled: (hospital: string, time: string) => `${hospital} đã đóng ca lúc ${time}.`,
    hospitalCancelled: 'Yêu cầu bệnh viện đã được huỷ.',
  },
  announce: {
    requested: 'Đã gửi yêu cầu tới bệnh viện.',
    cancelled: 'Đã huỷ yêu cầu bệnh viện.',
    prompt115: (name: string, text: string) => `${name}: ${text}`,
  },
} as const
