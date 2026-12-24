'use client'

import { Icon, type IconName } from '@/components/ui/Icon'
import { VI } from '../text'
import { SAFETY_ROLES, type SafetyRole } from './roles'

const ROLE_ICON: Readonly<Record<SafetyRole, IconName>> = {
  family: 'users',
  hospital: 'hospital',
  government: 'chart-column',
}

export interface RoleSwitchProps {
  readonly role: SafetyRole
  readonly onSelect: (role: SafetyRole) => void
}

/**
 * "Xem với vai trò: Người thân | Bệnh viện | Cơ quan nhà nước". Native radio buttons in a fieldset: Tab reaches the
 * group, the arrow keys move the choice, and screen readers read the group name, each label and which one is checked.
 * A polite live region also reads the new role after a switch. The switch only picks a screen; it grants nothing.
 */
export function RoleSwitch({ role, onSelect }: RoleSwitchProps) {
  return (
    <fieldset className="glass sf-roles c12">
      <legend className="sf-roles-legend">{VI.roles.groupLabel}</legend>
      <div className="sf-roles-options">
        {SAFETY_ROLES.map((r) => (
          <label key={r} className="sf-role" data-checked={r === role || undefined}>
            <input type="radio" name="sf-role" value={r} checked={r === role} onChange={() => onSelect(r)} />
            <span className="ic" aria-hidden="true"><Icon name={ROLE_ICON[r]} /></span>
            <span>{VI.roles.label[r]}</span>
          </label>
        ))}
      </div>
      <p className="sf-sr" role="status" aria-live="polite" aria-atomic="true">{VI.roles.current(VI.roles.label[role])}</p>
    </fieldset>
  )
}
