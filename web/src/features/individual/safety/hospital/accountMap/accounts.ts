/**
 * The connected accounts of the hospital map: their type, the pure rules, and sample data. Real people come from
 * realAccounts.ts; once the backend lists every connected account, `sampleAccounts` and the "Thử cảnh báo" buttons go.
 */

import type { Position } from '../../incident'
import type { MedicalStatus } from '../../types'
import type { CaseTrigger } from '../hospitalTypes'

export interface AccountAlert {
  /** Null: the person asked for help, or a cause this web does not know. */
  readonly trigger: CaseTrigger | null
  /** When it began (ms, real clock). */
  readonly since: number
}

/** The request that went to hospitals for an account's alert. */
export interface HospitalRequest {
  /** As the backend wrote it: also names the case (accountCase.ts). */
  readonly requestedAt: string | null
  readonly status: MedicalStatus | null
  /** The hospital that took it, or null. */
  readonly hospital: string | null
  readonly acceptedAt: string | null
}

export interface ConnectedAccount {
  readonly id: string
  /** From the backend, not made up. */
  readonly isReal: boolean
  readonly name: string
  readonly age: number | null
  readonly area: string | null
  /** Null: not known, so listed but not on the map. */
  readonly position: Position | null
  readonly heartRate: number | null
  /** Null: nothing wrong. */
  readonly alert: AccountAlert | null
  /** Null: nothing was sent to hospitals (always so for samples). */
  readonly request: HospitalRequest | null
}

/** Heart rates a sample alert shows. */
const ALERT_BPM: Readonly<Record<CaseTrigger, number>> = { HEART_RATE_HIGH: 148, HEART_RATE_LOW: 38 }
const RESTING_BPM = 74
/** The one alert on screen at the start began this long ago. */
const FIRST_ALERT_AGE_MS = 2 * 60_000

type Seed = readonly [name: string, age: number, area: string, lat: number, lng: number, heartRate: number]
const SEEDS: readonly Seed[] = [
  ['Bà Nguyễn Thị Mẫu An', 78, 'Hải Châu', 16.0600, 108.2190, 72],
  ['Ông Trần Văn Mẫu Bình', 71, 'Thanh Khê', 16.0650, 108.1880, 68],
  ['Bà Lê Thị Mẫu Cúc', 66, 'Thuận Phước', 16.0830, 108.2180, 77],
  ['Ông Phạm Văn Mẫu Dũng', 82, 'Mỹ An', 16.0440, 108.2420, 70],
  ['Bà Võ Thị Mẫu Hạnh', 59, 'Hòa Minh', 16.0600, 108.1690, 81],
  ['Ông Đặng Văn Mẫu Khoa', 74, 'An Hải Bắc', 16.0760, 108.2370, 65],
  ['Bà Bùi Thị Mẫu Lan', 69, 'Khuê Trung', 16.0290, 108.2110, 73],
  ['Ông Hồ Văn Mẫu Minh', 63, 'Hòa Khánh', 16.0700, 108.1500, 79],
  ['Bà Ngô Thị Mẫu Nga', 85, 'Mân Thái', 16.0880, 108.2450, 67],
  ['Ông Dương Văn Mẫu Phúc', 77, 'Hòa Xuân', 16.0020, 108.2230, 71],
  ['Bà Lý Thị Mẫu Quyên', 61, 'Hòa Quý', 15.9850, 108.2400, 76],
  ['Ông Mai Văn Mẫu Sơn', 73, 'Hòa Phát', 16.0310, 108.1810, 69],
]
const FIRST_ALERT_INDEX = 5

/** Twelve made-up people around Da Nang, one of them with an alert. */
export function sampleAccounts(now: number): ConnectedAccount[] {
  const accounts = SEEDS.map(([name, age, area, lat, lng, heartRate], i) => (
    { id: `sample-${i + 1}`, isReal: false, name, age, area, position: { lat, lng }, heartRate, alert: null, request: null }
  ))
  return raiseAlert(accounts, accounts[FIRST_ALERT_INDEX].id, 'HEART_RATE_HIGH', now - FIRST_ALERT_AGE_MS)
}

export const raiseAlert = (accounts: readonly ConnectedAccount[], id: string, trigger: CaseTrigger, now: number): ConnectedAccount[] =>
  accounts.map((a) => (a.id === id ? { ...a, heartRate: ALERT_BPM[trigger], alert: { trigger, since: now } } : a))

export const clearAlert = (accounts: readonly ConnectedAccount[], id: string): ConnectedAccount[] =>
  accounts.map((a) => (a.id === id ? { ...a, heartRate: RESTING_BPM, alert: null } : a))

/** Alerts first, the newest on top; everyone else keeps their order. */
export const alertsFirst = (accounts: readonly ConnectedAccount[]): ConnectedAccount[] =>
  [...accounts].sort((a, b) => (b.alert?.since ?? 0) - (a.alert?.since ?? 0))
