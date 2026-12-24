'use client'

import { useState } from 'react'
import { insideSyncApiBase } from '@/config/insideSync'
import { createSafetyApi, type SafetyApi } from './api'
import { GovernmentView } from './government/GovernmentView'
import { HospitalView } from './hospital/HospitalView'
import { RoleGate } from './roles/RoleGate'
import { useSafetyRole } from './roles/roles'
import { RoleSwitch } from './roles/RoleSwitch'
import { SharedAccountNote } from './roles/SharedAccountNote'
import { useRoleSession } from './roles/useRoleSession'
import { createCareApi, type CareApi } from './shared/careApi'
import { SignInCard } from './SignInCard'
import { SAFETY_LANG } from './text'
import { WatchView } from './WatchView'
import './safety.css'

interface Clients {
  readonly safety: SafetyApi
  readonly care: CareApi
}

/**
 * Safety calls (`<main data-page="safety">`, at `/safety-call` inside SafetyApp): real data from the InsideSync backend, always in
 * Vietnamese, seen as one of three roles picked at the top (`?view=family|hospital|government`, default family).
 * Each role has its own token (roles/roleSession). One sign-in also opens every role that has none yet; a role with
 * its own account keeps it, and a quiet line says when the role on screen shares its account with another role.
 * Switching keeps the others signed in, and only the role on screen talks to the backend.
 * - Family: the helper's own alerts (sign-in form, then the watched incidents, polled while the browser tab is visible).
 * - Hospital, government: sign-in, then `GET /care/me`, then the view only for a member of the right organization.
 */
export function SafetyPage() {
  const [clients] = useState<Clients | null>(() => {
    const base = insideSyncApiBase()
    return base ? { safety: createSafetyApi(base), care: createCareApi(base) } : null
  })
  const [role, setRole] = useSafetyRole()

  // The route only exists when the base URL is set (config/insideSync); this guards a direct render.
  if (!clients) return null
  return (
    <main className="grid sf" data-page="safety" data-role={role} lang={SAFETY_LANG} dir="ltr">
      <RoleSwitch role={role} onSelect={setRole} />
      {role === 'family' && <FamilySession key="family" api={clients.safety} />}
      {role === 'hospital' && <RoleGate key="hospital" role="hospital" api={clients.care} view={HospitalView} />}
      {role === 'government' && <RoleGate key="government" role="government" api={clients.care} view={GovernmentView} />}
    </main>
  )
}

/** The family session (roles/useRoleSession): the sign-in form, or the watched incidents. */
function FamilySession({ api }: { api: SafetyApi }) {
  const { token, isShared, notice, handleSignedIn, handleSignOut, handleUseOtherAccount } = useRoleSession('family')

  if (!token) return <SignInCard role="family" login={(email, password) => api.login(email, password)} notice={notice} onSignedIn={handleSignedIn} />
  return (
    <>
      {isShared && <SharedAccountNote role="family" onUseOtherAccount={handleUseOtherAccount} />}
      <WatchView key={token} api={api} token={token} onSignOut={handleSignOut} />
    </>
  )
}
