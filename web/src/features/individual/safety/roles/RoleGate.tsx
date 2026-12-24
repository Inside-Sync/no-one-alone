'use client'

import { useEffect, useState, type ComponentType } from 'react'
import { Icon } from '@/components/ui/Icon'
import { SignInCard } from '../SignInCard'
import { organizationOf, type CareApi, type CareOrganization } from '../shared/careApi'
import { isCareApiError } from '../shared/http'
import { SHARED_VI } from '../shared/sharedText'
import { NoRoleCard } from './NoRoleCard'
import { ORGANIZATION_TYPE_OF, type OrganizationRole } from './roles'
import { SharedAccountNote } from './SharedAccountNote'
import { useRoleSession } from './useRoleSession'

/** What a hospital or government view gets once the account is known to be a member of the right organization. */
export interface RoleViewProps {
  /** The InsideSync client; build the view's own endpoints on `api.request`. */
  readonly api: CareApi
  readonly token: string
  /** The organization the view acts for (`GET /care/me`). */
  readonly organization: CareOrganization
  /**
   * Ends this role's session, and every other role signed in with the same token. `expired = true` after a 401 (or a 403
   * without a known code): the form says so.
   */
  readonly onSignOut: (expired: boolean) => void
  /** A call answered `403 NOT_ORGANIZATION_MEMBER` (membership ended mid-session): the gate shows NoRoleCard. */
  readonly onForbidden: () => void
}

export interface RoleGateProps {
  readonly role: OrganizationRole
  readonly api: CareApi
  readonly view: ComponentType<RoleViewProps>
}

/**
 * The hospital or government session (roles/useRoleSession): sign-in, then `GET /care/me`, then the view only for a
 * member of an organization of the right type; anyone else sees NoRoleCard and no case or figure endpoint is called.
 * A token shared with another role is checked the same way: sharing it grants nothing.
 */
export function RoleGate({ role, api, view }: RoleGateProps) {
  const { token, isShared, notice, handleSignedIn, handleSignOut, handleUseOtherAccount } = useRoleSession(role)

  if (!token) return <SignInCard role={role} login={(email, password) => api.login(email, password)} notice={notice} onSignedIn={handleSignedIn} />
  return (
    <>
      {isShared && <SharedAccountNote role={role} onUseOtherAccount={handleUseOtherAccount} />}
      <MembershipCheck key={token} role={role} api={api} token={token} view={view} onSignOut={handleSignOut} onUseOtherAccount={handleUseOtherAccount} />
    </>
  )
}

type Membership =
  | { readonly kind: 'checking' }
  | { readonly kind: 'member'; readonly organization: CareOrganization }
  | { readonly kind: 'none' }
  | { readonly kind: 'failed'; readonly reason: 'network' | 'server' }

interface MembershipCheckProps {
  readonly role: OrganizationRole
  readonly api: CareApi
  readonly token: string
  readonly view: ComponentType<RoleViewProps>
  readonly onSignOut: (expired: boolean) => void
  readonly onUseOtherAccount: () => void
}

function MembershipCheck({ role, api, token, view: View, onSignOut, onUseOtherAccount }: MembershipCheckProps) {
  const [membership, setMembership] = useState<Membership>({ kind: 'checking' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const ctrl = new AbortController()
    api.me(token, ctrl.signal).then(
      (me) => {
        if (ctrl.signal.aborted) return
        const organization = organizationOf(me, ORGANIZATION_TYPE_OF[role])
        setMembership(organization ? { kind: 'member', organization } : { kind: 'none' })
      },
      (e: unknown) => {
        if (ctrl.signal.aborted) return
        const kind = isCareApiError(e) ? e.kind : 'server'
        if (kind === 'aborted') return
        if (kind === 'unauthorized') { onSignOut(true); return }
        // `/care/me` never answers 403 NOT_ORGANIZATION_MEMBER to a signed-in user; if it does, it still means no role.
        if (kind === 'forbidden') { setMembership({ kind: 'none' }); return }
        setMembership({ kind: 'failed', reason: kind === 'network' ? 'network' : 'server' })
      },
    )
    return () => ctrl.abort()
  }, [api, token, role, attempt, onSignOut])

  const handleRetry = () => {
    setMembership({ kind: 'checking' })
    setAttempt((n) => n + 1)
  }
  // Membership ended mid-session: NoRoleCard. No token is cleared, so no other role is signed out.
  const handleForbidden = () => setMembership({ kind: 'none' })

  switch (membership.kind) {
    case 'member':
      return <View api={api} token={token} organization={membership.organization} onSignOut={onSignOut} onForbidden={handleForbidden} />
    case 'none':
      return <NoRoleCard role={role} onUseOtherAccount={onUseOtherAccount} />
    case 'failed':
      return (
        <article className="glass card c12 sf-gate" aria-labelledby={`sfGateTitle-${role}`}>
          <h2 id={`sfGateTitle-${role}`}>{SHARED_VI.membership.failedTitle}</h2>
          <p className="sf-error" role="alert">
            <span className="ic"><Icon name="triangle-alert" /></span>{SHARED_VI.membership.failed[membership.reason]}
          </p>
          <div className="sf-gate-actions">
            <button type="button" className="btn" onClick={handleRetry}>{SHARED_VI.membership.retry}</button>
            <button type="button" className="btn soft" onClick={() => onSignOut(false)}>{SHARED_VI.signOut}</button>
          </div>
        </article>
      )
    default:
      return (
        <p className="glass card c12 sf-gate sf-note" role="status">
          <span className="ic"><Icon name="refresh-cw" /></span>{SHARED_VI.membership.checking}
        </p>
      )
  }
}
