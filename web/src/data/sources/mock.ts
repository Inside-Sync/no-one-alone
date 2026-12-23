import { currentLanguage } from '@/i18n'
import { cityScene } from '../fixtures/city'
import { defaultShare } from '../fixtures/share'
import type { DataSource } from './source'
import type {
  AuditEntry, CareRecord, CircleMember, DeviceFeed, HealthData, HospitalData, Lineage, OrbitScene,
  Person, SharePerson, ShareMatrix, GovernmentData, ScreeningData, SignalsData, Surroundings,
  TreatmentData, PatientsData, OverviewData,
} from '../types'

/**
 * The mock's content per language: `src/locales/{lng}/data/{file}.json`, one object per file keyed by the export
 * name it had as a TS fixture. A file missing in a language falls back to English.
 */
const files = import.meta.glob<Record<string, unknown>>('../../locales/*/data/*.json', { eager: true, import: 'default' })

function data<T>(file: string, key: string): T {
  const at = (lng: string) => files[`../../locales/${lng}/data/${file}.json`]?.[key]
  const v = at(currentLanguage()) ?? at('en')
  if (v === undefined) throw new Error(`mock data ${file}.${key} not found`)
  return v as T
}

const clone = <T>(v: T): T => structuredClone(v)

type Named = { id: string; name: string }
/**
 * The name the mock gives each person in `lng`, by id: circle members (short name, as on the share list and the
 * orbit), `self` (the person's full name) and `selfShort` (her name on the orbit).
 */
function namesIn(lng: string): Record<string, string> {
  const at = (file: string, key: string) => files[`../../locales/${lng}/data/${file}.json`]?.[key]
  const out: Record<string, string> = {}
  for (const n of (at('circle', 'careCircle') as Named[] | undefined) ?? []) out[n.id] = n.name.split(' · ')[0]
  for (const key of ['circleOrbit', 'sharePeople'] as const) for (const n of (at('circle', key) as Named[] | undefined) ?? []) out[n.id] = n.name
  const self = (at('margaret', 'margaret') as { name?: string } | undefined)?.name
  if (self) out.self = self
  const short = (at('circle', 'orbitScene') as { centre?: { name?: string } } | undefined)?.centre?.name
  if (short) out.selfShort = short
  return out
}

/**
 * A name from Firestore in the language in use. The seed writes the English names; while a member (or the person,
 * id `self` / `selfShort`) still has the English mock's name, the mock's name in the current language is shown
 * instead (Khalid → Khang in Vietnamese). A name changed in Firestore is shown as it is.
 */
export function localName(id: string, seedName: string): string {
  const lng = currentLanguage()
  if (lng === 'en') return seedName
  const en = namesIn('en')[id]
  const local = namesIn(lng)[id]
  return en !== undefined && local && seedName === en ? local : seedName
}

let share: ShareMatrix = clone(defaultShare)
let audit: AuditEntry[] = []

/** Restore the in-memory consent matrix and audit log (for tests and the demo's "reset"). */
export function resetMockSource(): void {
  share = clone(defaultShare)
  audit = []
}

/**
 * Reads serve a fresh copy of each fixture so callers cannot mutate shared
 * module state. Writes (consent, audit) live in memory only.
 */
export const mockSource: DataSource = {
  async getPerson() {
    return clone(data<Person>('margaret', 'margaret'))
  },
  async getHealth() {
    return clone(data<HealthData>('health', 'health'))
  },
  async getSurroundings() {
    return clone(data<Surroundings>('around', 'surroundings'))
  },
  async getLineage() {
    return clone(data<Lineage>('lineage', 'lineage'))
  },
  async getCareRecord() {
    return clone(data<CareRecord>('record', 'careRecord'))
  },
  async getDeviceFeed() {
    return clone(data<DeviceFeed>('device', 'deviceFeed'))
  },
  async getCareCircle() {
    return clone(data<CircleMember[]>('circle', 'careCircle'))
  },
  async getSharePeople() {
    return clone(data<SharePerson[]>('circle', 'sharePeople'))
  },
  async getHospital() {
    return clone(data<HospitalData>('hospital', 'hospital'))
  },
  async getGovernment() {
    return clone(data<GovernmentData>('government', 'government'))
  },
  async getSignals() {
    return clone(data<SignalsData>('signals', 'signals'))
  },
  async getScreening() {
    return clone(data<ScreeningData>('screening', 'screening'))
  },
  async getTreatment() {
    return clone(data<TreatmentData>('treatment', 'treatment'))
  },
  async getPatients() {
    return clone(data<PatientsData>('patients', 'patients'))
  },
  async getOverview() {
    return clone(data<OverviewData>('overview', 'overview'))
  },
  async getCityScene() {
    return clone(cityScene)
  },
  async getOrbitScene() {
    return clone(data<OrbitScene>('circle', 'orbitScene'))
  },
  async getShare() {
    return clone(share)
  },
  async saveShare(viewer, cat, on) {
    share = { ...share, [viewer]: { ...share[viewer], [cat]: on } }
  },
  async appendAudit(entry) {
    audit = [...audit, clone(entry)]
  },
  async getAudit() {
    return clone(audit)
  },
}
