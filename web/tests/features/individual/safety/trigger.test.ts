import { stepsOf, triggerText } from '@/features/individual/safety/incident'
import { triggerText as hospitalTriggerText } from '@/features/individual/safety/hospital/hospitalRules'
import { incident } from './fixtures'

const text = (i: ReturnType<typeof incident>) => JSON.stringify(stepsOf(i))

describe('an alert without a heart trigger never reads as a heart alert', () => {
  test('the wearer pressed "Cần giúp": no heart alert and no AI call in the steps', () => {
    const i = incident({ triggerKind: null, outcome: 'HELP_REQUESTED' })
    expect(text(i)).toContain('Người đeo tự báo cần giúp')
    expect(text(i)).not.toMatch(/nhịp tim|Cuộc gọi AI/i)
    expect(hospitalTriggerText({ triggerKind: null, outcome: 'HELP_REQUESTED' })).toBe('Không có cảnh báo tim, người đeo tự báo')
  })
  test('an unknown cause reads as unknown', () => {
    const i = incident({ triggerKind: null, outcome: 'NO_ANSWER' })
    expect(text(i)).not.toMatch(/nhịp tim/i)
    expect(triggerText(i)).toBe('Chưa rõ lý do báo')
    expect(hospitalTriggerText({ triggerKind: null, outcome: 'NO_ANSWER' })).toBe('Chưa rõ')
  })
  test('a real heart alert still says so', () => {
    expect(text(incident({ triggerKind: 'HEART_RATE_HIGH' }))).toContain('Cảnh báo nhịp tim')
  })
})
