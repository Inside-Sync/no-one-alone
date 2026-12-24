'use client'

import { Icon } from '@/components/ui/Icon'
import { SHARED_VI } from '../shared/sharedText'
import type { SafetyRole } from './roles'

export interface SharedAccountNoteProps {
  readonly role: SafetyRole
  readonly onUseOtherAccount: () => void
}

/**
 * A quiet line under the role switch while the role on screen uses the same account as another role. It matters: a
 * hospital account opened as family shows "no alerts", which must not be read as the family member's own watch.
 */
export function SharedAccountNote({ role, onUseOtherAccount }: SharedAccountNoteProps) {
  return (
    <p className="sf-note sf-shared c12" data-role={role}>
      <span className="ic" aria-hidden="true"><Icon name="users" /></span>
      <span>{SHARED_VI.sharedAccount.note}</span>
      <button type="button" className="btn soft sm" onClick={onUseOtherAccount}>{SHARED_VI.sharedAccount.useOther}</button>
    </p>
  )
}
