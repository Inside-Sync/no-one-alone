import { useCallback, useState } from 'react'
import type { SignInNotice } from '../SignInCard'
import type { SafetyRole } from './roles'
import {
  readTokens, sharesToken, tokensAfterSignIn, tokensAfterSignOut, tokensWithoutRole, useRoleTokens, writeTokens,
} from './roleSession'

export interface RoleSession {
  /** This role's token, or null: show the sign-in form. */
  readonly token: string | null
  /** True when another role is signed in with the same token: show the shared-account line. */
  readonly isShared: boolean
  /** What the sign-in form says before any attempt (`expired` after a 401). */
  readonly notice: SignInNotice | null
  readonly handleSignedIn: (token: string) => void
  /** Ends every role holding this role's token. `expired = true` after a 401: the form says so. Stable. */
  readonly handleSignOut: (expired: boolean) => void
  /** Clears this role only and shows its sign-in form; the next sign-in there serves this role only. Stable. */
  readonly handleUseOtherAccount: () => void
}

/**
 * The session of the role on screen, as roles/roleSession stores it: the family view and the role gate both use it, so
 * both follow the same rules. The token is read from the store, so a sign-out under another role shows here too.
 */
export function useRoleSession(role: SafetyRole): RoleSession {
  const tokens = useRoleTokens()
  const [notice, setNotice] = useState<SignInNotice | null>(null)
  const [isOwnAccount, setIsOwnAccount] = useState(false)

  const handleSignedIn = (next: string) => {
    writeTokens(tokensAfterSignIn(readTokens(), role, next, isOwnAccount ? 'this-role' : 'fill-empty'))
    setNotice(null)
    setIsOwnAccount(false)
  }
  // Stable, because the membership check's effect and the views' polling call them.
  const handleSignOut = useCallback((expired: boolean) => {
    writeTokens(tokensAfterSignOut(readTokens(), role))
    setNotice(expired ? 'expired' : null)
    setIsOwnAccount(false)
  }, [role])
  const handleUseOtherAccount = useCallback(() => {
    writeTokens(tokensWithoutRole(readTokens(), role))
    setNotice(null)
    setIsOwnAccount(true)
  }, [role])

  return { token: tokens[role], isShared: sharesToken(tokens, role), notice, handleSignedIn, handleSignOut, handleUseOtherAccount }
}
