import { Icon, type IconName } from '@/components/ui/Icon'
import { ACCOUNT_MAP_VI } from './accountMapText'
import { HOSPITAL_SCREENS, type HospitalScreen } from './screen'

const SCREEN_ICON: Readonly<Record<HospitalScreen, IconName>> = { cases: 'clipboard-list', map: 'map-pin' }

/** "Danh sách ca | Bản đồ". The number of waiting cases stays in view on the map too. */
export function ScreenSwitch({ screen, waiting, onSelect }: {
  screen: HospitalScreen
  waiting: number
  onSelect: (screen: HospitalScreen) => void
}) {
  const T = ACCOUNT_MAP_VI.screens
  return (
    <div className="glass hs-tabs c12" role="group" aria-label={T.label}>
      {HOSPITAL_SCREENS.map((s) => (
        <button key={s} type="button" className={`hs-tab${s === screen ? ' is-current' : ''}`} aria-pressed={s === screen} onClick={() => onSelect(s)}>
          <span className="ic" aria-hidden="true"><Icon name={SCREEN_ICON[s]} /></span>
          {T.name[s]}
          {s === 'cases' && screen === 'map' && waiting > 0 && <span className="hs-tab-count is-urgent">{T.waiting(waiting)}</span>}
        </button>
      ))}
    </div>
  )
}
