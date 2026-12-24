import {
  actionErrorText, cannotRequestText, closeReasonText, helperRows, hospitalHold, hospitalRequestReason, lineInStrip, medicalLine,
  milestones, nobodyComing, prompt115Text,
} from '@/features/individual/safety/family/medical'
import {
  CANNOT_REQUEST_REASONS, MEDICAL_STATUSES, NO_HOSPITAL_REASONS, PROMPT_115_REASONS, type MedicalView,
} from '@/features/individual/safety/types'
import { incident } from '../fixtures'
import { helper, medical } from './familyFixtures'

const NAME = 'Bà Lan'
const BV = { name: 'Bệnh viện Thử', phone: '028 1234 5678' }
/** Words that would read as "all fine"; no text for an unknown or alarming state may use them. */
const FINE = /mọi việc ổn|an toàn|không sao/

describe('hospital state line, per medical.status', () => {
  test.each([
    ['NONE', medical(), null],
    ['REQUESTED', medical({ status: 'REQUESTED' }), 'Đã gửi yêu cầu. Đang chờ bệnh viện nhận.'],
    ['ACCEPTED', medical({ status: 'ACCEPTED', hospital: BV, acceptedAt: '2026-12-23T14:35:00Z' }), 'Bệnh viện Thử đã nhận lúc 21:35. Xe chưa xuất phát.'],
    ['DISPATCHED', medical({ status: 'DISPATCHED', hospital: BV, dispatchedAt: '2026-12-23T14:37:00Z' }), 'Xe của Bệnh viện Thử đã xuất phát lúc 21:37.'],
    ['ARRIVED', medical({ status: 'ARRIVED', hospital: BV, arrivedAt: '2026-12-23T14:49:00Z' }), 'Xe của Bệnh viện Thử đã tới lúc 21:49.'],
    ['NO_HOSPITAL', medical({ status: 'NO_HOSPITAL' }), 'Không bệnh viện nào nhận. Hãy gọi 115 ngay.'],
  ] as const)('%s', (_s, m, text) => {
    expect(medicalLine(m, NAME)?.text ?? null).toBe(text)
  })
  test('every known status is covered', () => {
    expect(MEDICAL_STATUSES).toEqual(['NONE', 'REQUESTED', 'ACCEPTED', 'DISPATCHED', 'ARRIVED', 'NO_HOSPITAL'])
  })
  test('an unknown status (newer backend) is neutral, points to 115 and never reads as fine', () => {
    const line = medicalLine(medical({ status: null }), NAME)
    expect(line).toEqual({ text: 'Chưa rõ tình trạng yêu cầu bệnh viện. Nếu nguy cấp, hãy gọi 115.', tone: 'alert' })
    expect(line?.text).not.toMatch(FINE)
  })
  test('no hospital name yet reads "Bệnh viện"; an unreadable time says so instead of inventing one', () => {
    expect(medicalLine(medical({ status: 'ACCEPTED', acceptedAt: 'not a time' }), NAME)?.text).toBe('Bệnh viện đã nhận lúc chưa rõ giờ. Xe chưa xuất phát.')
  })
})

describe('no hospital, per noHospitalReason', () => {
  test.each([
    ['NO_AREA', 'Bà Lan chưa có địa chỉ theo tỉnh, thành nên không gửi được tới bệnh viện. Hãy gọi 115 ngay.'],
    ['NO_HOSPITAL_IN_AREA', 'Chưa có bệnh viện nào trong khu vực dùng hệ thống. Hãy gọi 115 ngay.'],
    ['ALL_DECLINED', 'Không bệnh viện nào nhận. Hãy gọi 115 ngay.'],
    ['EXPIRED', 'Không bệnh viện nào nhận. Hãy gọi 115 ngay.'],
    ['WITHDRAWN', 'Bệnh viện đã rút khỏi ca. Hãy gọi 115 ngay nếu cần.'],
  ] as const)('%s', (reason, text) => {
    const line = medicalLine(medical({ status: 'NO_HOSPITAL', noHospitalReason: reason }), NAME)
    expect(line).toEqual({ text, tone: 'alert' })
  })
  test('the list matches the contract', () => {
    expect(NO_HOSPITAL_REASONS).toEqual(['NO_AREA', 'NO_HOSPITAL_IN_AREA', 'ALL_DECLINED', 'EXPIRED', 'WITHDRAWN'])
  })
})

describe('why "Báo bệnh viện" is not offered, per cannotRequestReason', () => {
  test.each([
    ['NOT_CONSENTED', 'Bà Lan chưa đồng ý chia sẻ với bệnh viện. Nếu nguy cấp, hãy gọi 115.'],
    ['NOT_ON_SCENE', 'Đã có người đang tới. Người đã tới nơi mới báo được bệnh viện. Nếu nguy cấp, hãy gọi 115.'],
    ['ALREADY_OPEN', 'Đã có một yêu cầu bệnh viện đang mở.'],
    ['LIMIT_REACHED', 'Đã gửi yêu cầu đủ số lần. Hãy gọi 115.'],
    ['INCIDENT_CLOSED', 'Cảnh báo đã đóng, không báo bệnh viện được nữa.'],
  ] as const)('%s', (reason, text) => {
    expect(cannotRequestText(medical({ cannotRequestReason: reason }), NAME)).toBe(text)
  })
  test('the list matches the contract', () => {
    expect(CANNOT_REQUEST_REASONS).toEqual(['NOT_CONSENTED', 'NOT_ON_SCENE', 'ALREADY_OPEN', 'LIMIT_REACHED', 'INCIDENT_CLOSED'])
  })
  test('none when it can be sent, or when a request is open (the state line says it)', () => {
    expect(cannotRequestText(medical({ canRequestHospital: true }), NAME)).toBeNull()
    expect(cannotRequestText(medical({ status: 'REQUESTED', cannotRequestReason: 'ALREADY_OPEN' }), NAME)).toBeNull()
  })
  test('an unknown or missing reason is neutral and points to 115', () => {
    expect(cannotRequestText(medical({ cannotRequestReason: null, cannotRequestReasonRaw: 'SOMETHING_NEW' }), NAME))
      .toBe('Lúc này chưa báo được bệnh viện. Nếu nguy cấp, hãy gọi 115.')
    expect(cannotRequestText(medical({ status: 'NO_HOSPITAL' }), NAME)).toBe('Lúc này chưa báo được bệnh viện. Nếu nguy cấp, hãy gọi 115.')
  })
})

describe('the red 115 strip, per prompt115Reason', () => {
  test.each([
    ['NO_ACCEPT_YET', medical({ status: 'REQUESTED' }), 'Chưa bệnh viện nào nhận. Hãy gọi 115 ngay. Yêu cầu vẫn đang mở.'],
    ['NO_HOSPITAL', medical({ status: 'NO_HOSPITAL' }), 'Không bệnh viện nào nhận. Hãy gọi 115 ngay.'],
    ['HOSPITAL_WITHDREW', medical({ status: 'NO_HOSPITAL', hospital: BV }), 'Bệnh viện Thử đã rút khỏi ca. Hãy gọi 115 ngay nếu cần.'],
    ['DISPATCH_LATE', medical({ status: 'ACCEPTED', hospital: BV }), 'Bệnh viện Thử đã nhận nhưng xe chưa xuất phát. Hãy gọi 115 nếu nguy cấp.'],
  ] as const)('%s', (reason, m, text) => {
    expect(prompt115Text({ ...m, prompt115: true, prompt115Reason: reason }, NAME)).toBe(text)
  })
  test('the list matches the contract', () => {
    expect(PROMPT_115_REASONS).toEqual(['NO_ACCEPT_YET', 'NO_HOSPITAL', 'HOSPITAL_WITHDREW', 'DISPATCH_LATE'])
  })
  test('with no hospital, the strip gives the specific reason and the hospital block leaves its line out', () => {
    const m: MedicalView = medical({ status: 'NO_HOSPITAL', noHospitalReason: 'NO_AREA', prompt115: true, prompt115Reason: 'NO_HOSPITAL' })
    expect(prompt115Text(m, NAME)).toBe('Bà Lan chưa có địa chỉ theo tỉnh, thành nên không gửi được tới bệnh viện. Hãy gọi 115 ngay.')
    expect(lineInStrip(m)).toBe(true)
    expect(lineInStrip({ ...m, prompt115: false })).toBe(false)
  })
  test('an unknown reason still asks for 115; no prompt means no strip', () => {
    expect(prompt115Text(medical({ prompt115: true, prompt115Reason: null }), NAME)).toBe('Hãy gọi 115 ngay nếu nguy cấp.')
    expect(prompt115Text(medical({ prompt115: false, prompt115Reason: 'NO_ACCEPT_YET' }), NAME)).toBeNull()
  })
})

test('whether a hospital holds the case; an unknown status may', () => {
  expect(hospitalHold(null)).toBe('none')
  expect(hospitalHold(medical())).toBe('none')
  expect(hospitalHold(medical({ status: 'NO_HOSPITAL' }))).toBe('none')
  expect(hospitalHold(medical({ status: 'REQUESTED' }))).toBe('waiting')
  for (const s of ['ACCEPTED', 'DISPATCHED', 'ARRIVED'] as const) expect(hospitalHold(medical({ status: s }))).toBe('held')
  expect(hospitalHold(medical({ status: null }))).toBe('unknown')
})

test('milestones use only the times the server sent', () => {
  expect(milestones(medical({ requestedAt: '2026-12-23T14:33:00Z', dispatchedAt: '2026-12-23T14:37:00Z' })))
    .toEqual([{ id: 'requested', label: 'Gửi yêu cầu', at: '21:33' }, { id: 'dispatched', label: 'Xe xuất phát', at: '21:37' }])
  expect(milestones(medical())).toEqual([])
})

test('request reason: on scene, red flag, or nobody coming', () => {
  expect(hospitalRequestReason({ myResponse: 'ARRIVED', outcome: 'NO_ANSWER' })).toBe('ON_SCENE_ASSESSMENT')
  expect(hospitalRequestReason({ myResponse: 'NONE', outcome: 'RED_FLAG' })).toBe('RED_FLAG')
  expect(hospitalRequestReason({ myResponse: null, outcome: null })).toBe('NO_RESPONDER')
})

test('helpers: there and on the way first, "Bạn" for me, an unknown answer reads "Chưa rõ" and goes last', () => {
  const rows = helperRows([
    helper({ displayName: 'A', response: 'CANNOT', respondedAt: '2026-12-23T14:34:00Z' }),
    helper({ displayName: 'B', response: null }),
    helper({ displayName: 'C', response: 'ON_MY_WAY', respondedAt: '2026-12-23T14:33:00Z' }),
    helper({ displayName: 'Tôi', response: 'ARRIVED', isMe: true, respondedAt: '2026-12-23T14:39:00Z' }),
    helper({ displayName: null, response: 'NONE' }),
  ])
  expect(rows.map((r) => [r.name, r.label, r.at])).toEqual([
    ['Bạn', 'Đã tới', '21:39'],
    ['C', 'Đang tới', '21:33'],
    ['Một người trong Vòng sức khỏe', 'Chưa trả lời', null],
    ['A', 'Không tới được', '21:34'],
    ['B', 'Chưa rõ', null],
  ])
})

test('nobody coming: only known when the backend sends the list', () => {
  expect(nobodyComing({ helpers: null })).toBe(false)
  expect(nobodyComing({ helpers: [] })).toBe(true)
  expect(nobodyComing({ helpers: [helper({ response: 'CANNOT' }), helper({ response: null })] })).toBe(true)
  expect(nobodyComing({ helpers: [helper({ response: 'ON_MY_WAY' })] })).toBe(false)
})

describe('why a closed alert closed, true to closeReason', () => {
  const closed = (over: Parameters<typeof incident>[0]) => incident({ status: 'CLOSED', ...over })
  test.each([
    ['USER_OK', 'Bà Lan đã trả lời là ổn trong cuộc gọi kiểm tra. Cảnh báo đã đóng lúc 21:50.'],
    ['USER_OK_LATE', 'Bà Lan đã báo là ổn sau khi Vòng sức khỏe được báo. Cảnh báo đã đóng lúc 21:50.'],
    ['HELPER_RESOLVED', 'Một người trong Vòng sức khỏe đã kiểm tra và đóng cảnh báo lúc 21:50.'],
    ['HOSPITAL_HANDLED', 'Bệnh viện đã đóng ca lúc 21:50.'],
    ['EXPIRED', 'Cảnh báo đã tự đóng lúc 21:50 vì mở quá lâu.'],
  ] as const)('%s', (reason, text) => {
    expect(closeReasonText(closed({ closeReason: reason }), '21:50')).toBe(text)
  })
  test('closed by a hospital names it; closed by one other helper names them', () => {
    expect(closeReasonText(closed({ closeReason: 'HOSPITAL_HANDLED', medical: medical({ status: 'ARRIVED', hospital: BV }) }), '21:50'))
      .toBe('Bệnh viện Thử đã đóng ca lúc 21:50.')
    expect(closeReasonText(closed({ closeReason: 'HELPER_RESOLVED', helpers: [helper({ displayName: 'Anh Tú', response: 'RESOLVED' })] }), '21:50'))
      .toBe('Anh Tú đã kiểm tra và đóng cảnh báo lúc 21:50.')
  })
  test('an unknown or missing reason gets no guessed text', () => {
    expect(closeReasonText(closed({ closeReason: null }), '21:50')).toBeNull()
  })
})

test('a refused hospital action is said in words, from the backend reason', () => {
  expect(actionErrorText({ kind: 'notConsented' }, NAME)).toBe('Bà Lan chưa đồng ý chia sẻ với bệnh viện. Nếu nguy cấp, hãy gọi 115.')
  expect(actionErrorText({ kind: 'notAllowed', reason: 'LIMIT_REACHED' }, NAME)).toBe('Đã gửi yêu cầu đủ số lần. Hãy gọi 115.')
  expect(actionErrorText({ kind: 'notAllowed', reason: null }, NAME)).toBe('Lúc này chưa báo được bệnh viện. Nếu nguy cấp, hãy gọi 115.')
  expect(actionErrorText({ kind: 'rejected' }, NAME)).toBe('InsideSync không nhận yêu cầu này. Trạng thái bên dưới là mới nhất.')
  expect(actionErrorText({ kind: 'notFound' }, NAME)).toBe('Bạn không còn được báo về cảnh báo này.')
})

test('no family text calls the wearer a patient or uses an emoji', async () => {
  const { MEDICAL_VI } = await import('@/features/individual/safety/family/medicalText')
  const all: string[] = []
  const walk = (v: unknown): void => {
    if (typeof v === 'string') all.push(v)
    else if (typeof v === 'function') all.push(String((v as (...a: string[]) => string)('X', 'Y')))
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(MEDICAL_VI)
  expect(all.length).toBeGreaterThan(50)
  for (const t of all) {
    expect(t).not.toMatch(/bệnh nhân/i)
    expect(t).not.toMatch(/\p{Extended_Pictographic}/u)
  }
})

test('steps: onSceneAt marks "someone is there", also on a closed alert, with its time', async () => {
  const { stepsOf } = await import('@/features/individual/safety/incident')
  const help = stepsOf(incident({ status: 'CLOSED', onSceneAt: '2026-12-23T14:38:00Z' })).find((s) => s.id === 'help')
  expect(help).toMatchObject({ label: 'Có người ở đó', at: '21:38', done: true })
})
