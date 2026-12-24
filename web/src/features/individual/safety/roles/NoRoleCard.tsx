'use client'

import { Icon } from '@/components/ui/Icon'
import { SHARED_VI } from '../shared/sharedText'
import type { OrganizationRole } from './roles'

export interface NoRoleCardProps {
  readonly role: OrganizationRole
  /** Clears this role only, so a family session opened with the same account stays signed in. */
  readonly onUseOtherAccount: () => void
}

/** Signed in, but the account is not a member of a hospital (or government body): nothing to show, only another account. */
export function NoRoleCard({ role, onUseOtherAccount }: NoRoleCardProps) {
  const titleId = `sfNoRoleTitle-${role}`
  return (
    <article className="glass card c12 sf-gate sf-norole" aria-labelledby={titleId} data-role={role}>
      <div className="ch">
        <span className="li"><span className="ic"><Icon name="lock" /></span></span>
        <h2 id={titleId}>{SHARED_VI.noRole.title[role]}</h2>
      </div>
      <p className="sf-lead">{SHARED_VI.noRole.body[role]}</p>
      <div className="sf-gate-actions">
        <button type="button" className="btn soft" onClick={onUseOtherAccount}>{SHARED_VI.noRole.otherAccount}</button>
      </div>
    </article>
  )
}
