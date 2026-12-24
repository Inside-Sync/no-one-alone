'use client'

import { useState, type FormEvent } from 'react'
import { Icon } from '@/components/ui/Icon'
import { isSafetyApiError } from './api'
import type { SafetyRole } from './roles/roles'
import { isCareApiError } from './shared/http'
import { SHARED_VI } from './shared/sharedText'
import { VI } from './text'

export type SignInNotice = 'expired'
type SignInError = 'unauthorized' | 'network' | 'server' | 'missing'

const errorText = (e: SignInError): string => (e === 'missing' ? VI.signIn.missing : VI.signIn.errors[e])

/** A failed sign-in, from either client (the family's SafetyApi or the shared CareApi), in what the form can say. */
function signInError(err: unknown): SignInError {
  const kind = isSafetyApiError(err) || isCareApiError(err) ? err.kind : null
  return kind === 'unauthorized' || kind === 'network' ? kind : 'server'
}

const titleOf = (role: SafetyRole): string => (role === 'family' ? VI.signIn.title : SHARED_VI.signIn.title[role])
const bodyOf = (role: SafetyRole): string => (role === 'family' ? VI.signIn.body : SHARED_VI.signIn.body[role])

export interface SignInCardProps {
  /** Whose session this form opens; it sets the title and the lead text. */
  readonly role: SafetyRole
  /** `POST /auth/login`; resolves to the access token. */
  readonly login: (email: string, password: string) => Promise<string>
  readonly notice: SignInNotice | null
  readonly onSignedIn: (token: string) => void
}

/** The InsideSync email and password form. The password is never stored; the token goes to the caller. */
export function SignInCard({ role, login, notice, onSignedIn }: SignInCardProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<SignInError | null>(null)

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return
    if (email.trim() === '' || password === '') { setError('missing'); return }
    setBusy(true)
    setError(null)
    try {
      const token = await login(email.trim(), password)
      setPassword('')
      onSignedIn(token)
    } catch (err) {
      setBusy(false)
      setError(signInError(err))
    }
  }

  const message = error ? errorText(error) : notice === 'expired' ? VI.signIn.errors.expired : null

  const titleId = `sfSignInTitle-${role}`
  return (
    <article className="glass card c12 sf-signin" aria-labelledby={titleId}>
      <div className="ch">
        <span className="li"><span className="ic"><Icon name="shield" /></span></span>
        <h2 id={titleId}>{titleOf(role)}</h2>
      </div>
      <p className="sf-lead">{bodyOf(role)}</p>
      <form className="sf-form" onSubmit={handleSubmit} noValidate>
        <label className="sf-field">
          <span>{VI.signIn.email}</span>
          <input type="email" name="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} required />
        </label>
        <label className="sf-field">
          <span>{VI.signIn.password}</span>
          <input type="password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} required />
        </label>
        {message && (
          <p className="sf-error" role="alert">
            <span className="ic"><Icon name="triangle-alert" /></span>{message}
          </p>
        )}
        <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
          <span className="ic"><Icon name="lock" /></span>{busy ? VI.signIn.submitting : VI.signIn.submit}
        </button>
      </form>
      <p className="fine">{VI.signIn.note}</p>
    </article>
  )
}
