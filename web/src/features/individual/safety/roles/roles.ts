/**
 * The three ways to look at the Safety calls tab: as family (the helper's own alerts), as a hospital (its cases) and as a
 * government body (area figures). The role is a choice of screen only; the backend checks every call against the
 * signed-in account's organization membership, so picking a role grants nothing.
 *
 * The role lives in the page URL (`?view=family|hospital|government`, default family), so each browser window can open
 * one role directly. It is written with `history.replaceState` (no new history entry), so the page also works outside
 * the router (tests) and the back button leaves the page instead of stepping through roles.
 */

import { useSyncExternalStore } from 'react'
import type { CareOrganizationType } from '../shared/careApi'

export const SAFETY_ROLES = ['family', 'hospital', 'government'] as const
export type SafetyRole = (typeof SAFETY_ROLES)[number]
/** The roles that need an organization membership (`GET /care/me`). */
export type OrganizationRole = Exclude<SafetyRole, 'family'>

/** The organization type each organization role needs (`GET /care/me`). */
export const ORGANIZATION_TYPE_OF: Readonly<Record<OrganizationRole, CareOrganizationType>> = {
  hospital: 'HOSPITAL',
  government: 'GOVERNMENT',
}

export const DEFAULT_ROLE: SafetyRole = 'family'
/** The query parameter that holds the role. */
export const ROLE_PARAM = 'view'

const isRole = (v: string | null): v is SafetyRole => v !== null && (SAFETY_ROLES as readonly string[]).includes(v)

/** The role named by a query string (`?view=hospital`); a missing or unknown value is family. */
export function roleFromSearch(search: string): SafetyRole {
  const raw = new URLSearchParams(search).get(ROLE_PARAM)
  return isRole(raw) ? raw : DEFAULT_ROLE
}

/** `search` with the role set, other parameters kept (`?view=hospital`). */
export function searchWithRole(search: string, role: SafetyRole): string {
  const params = new URLSearchParams(search)
  params.set(ROLE_PARAM, role)
  return `?${params.toString()}`
}

const listeners = new Set<() => void>()

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  window.addEventListener('popstate', fn)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('popstate', fn)
  }
}

const currentSearch = (): string => (typeof window === 'undefined' ? '' : window.location.search)
const serverSearch = (): string => ''

/** Writes the role into the URL of this window and tells every reader. */
export function writeRole(role: SafetyRole): void {
  const { pathname, hash, search } = window.location
  const next = searchWithRole(search, role)
  if (next === search) return
  window.history.replaceState(window.history.state, '', `${pathname}${next}${hash}`)
  for (const fn of listeners) fn()
}

/** The role in the URL of this window and the function that changes it. */
export function useSafetyRole(): [SafetyRole, (role: SafetyRole) => void] {
  const search = useSyncExternalStore(subscribe, currentSearch, serverSearch)
  return [roleFromSearch(search), writeRole]
}
