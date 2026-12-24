/**
 * The InsideSync sessions of the three roles. Each role keeps its access token under its own sessionStorage key, and
 * every token is gone when the browser tab closes. sessionStorage is per window, so three windows can each hold one role.
 *
 * One sign-in can serve several roles: signing in under one role also gives the token to every role that has none yet.
 * A role that already holds a token keeps it, so separate accounts per role still work. Signing out (or an expired
 * session) ends every role that holds that same token; roles signed in with another token stay signed in. The decisions
 * are pure functions on a `RoleTokens` snapshot; the store below only reads and writes them.
 *
 * Holding a token grants nothing: the hospital and government views still ask `GET /care/me` and show only to members.
 * Nothing here logs a token.
 */

import { useSyncExternalStore } from 'react'
import { SAFETY_ROLES, type SafetyRole } from './roles'

/** sessionStorage key per role. The family key is the one the family view has always used. */
export const TOKEN_KEYS: Readonly<Record<SafetyRole, string>> = {
  family: 'insidesync-safety-token',
  hospital: 'insidesync-safety-token-hospital',
  government: 'insidesync-safety-token-government',
}

/** The token each role holds now, or null when that role is signed out. */
export type RoleTokens = Readonly<Record<SafetyRole, string | null>>

/**
 * Who a sign-in serves. `fill-empty`: this role, plus every role without a token. `this-role`: this role only, used after
 * the person chose another account for this role (the shared-account line or NoRoleCard).
 */
export type SignInScope = 'fill-empty' | 'this-role'

const mapRoles = (fn: (role: SafetyRole) => string | null): RoleTokens => ({
  family: fn('family'),
  hospital: fn('hospital'),
  government: fn('government'),
})

const NO_TOKENS: RoleTokens = mapRoles(() => null)

/** The tokens after signing in under `role`. A role that already holds a token keeps it. */
export function tokensAfterSignIn(tokens: RoleTokens, role: SafetyRole, token: string, scope: SignInScope): RoleTokens {
  return mapRoles((r) => {
    if (r === role) return token
    if (scope === 'fill-empty' && tokens[r] === null) return token
    return tokens[r]
  })
}

/** The tokens after `role` signs out or its session expired: every role holding the same token is cleared. */
export function tokensAfterSignOut(tokens: RoleTokens, role: SafetyRole): RoleTokens {
  const ended = tokens[role]
  return mapRoles((r) => (r === role || (ended !== null && tokens[r] === ended) ? null : tokens[r]))
}

/** The tokens after clearing `role` only (another account for this role); the other roles keep theirs. */
export function tokensWithoutRole(tokens: RoleTokens, role: SafetyRole): RoleTokens {
  return mapRoles((r) => (r === role ? null : tokens[r]))
}

/** True when `role` is signed in with the same token as at least one other role. */
export function sharesToken(tokens: RoleTokens, role: SafetyRole): boolean {
  const own = tokens[role]
  return own !== null && SAFETY_ROLES.some((r) => r !== role && tokens[r] === own)
}

// The store: sessionStorage, plus a memory copy for a role whose write failed (storage blocked or full), so each
// role still works in memory until reload, as before.

const memory = new Map<SafetyRole, string | null>()
const listeners = new Set<() => void>()

export function readToken(role: SafetyRole): string | null {
  if (memory.has(role)) return memory.get(role) ?? null
  try {
    return sessionStorage.getItem(TOKEN_KEYS[role])
  } catch {
    return null
  }
}

function writeToken(role: SafetyRole, token: string | null): void {
  try {
    if (token === null) sessionStorage.removeItem(TOKEN_KEYS[role])
    else sessionStorage.setItem(TOKEN_KEYS[role], token)
    memory.delete(role)
  } catch {
    // Storage unavailable: keep the value in memory for this page.
    memory.set(role, token)
  }
}

let snapshot: RoleTokens = NO_TOKENS

/** The tokens of the three roles now. The same object comes back while nothing changed (for useSyncExternalStore). */
export function readTokens(): RoleTokens {
  const next = mapRoles(readToken)
  if (SAFETY_ROLES.some((r) => next[r] !== snapshot[r])) snapshot = next
  return snapshot
}

/** Writes the roles whose token changed and tells every reader, so each role's screen follows the storage. */
export function writeTokens(next: RoleTokens): void {
  const current = readTokens()
  const changed = SAFETY_ROLES.filter((r) => next[r] !== current[r])
  if (changed.length === 0) return
  for (const r of changed) writeToken(r, next[r])
  for (const fn of listeners) fn()
}

/** Sets one role's token, leaving the others alone. */
export const saveToken = (role: SafetyRole, token: string): void => writeTokens({ ...readTokens(), [role]: token })
/** Clears one role's token, leaving the others alone. */
export const clearToken = (role: SafetyRole): void => writeTokens(tokensWithoutRole(readTokens(), role))

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

const serverTokens = (): RoleTokens => NO_TOKENS

/** The tokens of the three roles, followed after every write through this module (any role's sign-in or sign-out). */
export function useRoleTokens(): RoleTokens {
  return useSyncExternalStore(subscribe, readTokens, serverTokens)
}
