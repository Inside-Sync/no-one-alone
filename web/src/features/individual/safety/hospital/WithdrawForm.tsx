'use client'

import { useId, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { REASON_MAX_LENGTH } from './hospitalApi'
import { withdrawReasonError } from './hospitalRules'
import { HOSPITAL_VI } from './hospitalText'

export interface WithdrawFormProps {
  readonly disabled: boolean
  readonly sending: boolean
  /** Called only with a reason of 1–200 characters (trimmed). */
  readonly onSubmit: (reason: string) => void
  readonly onCancel: () => void
}

/** "Rút khỏi ca": a reason is required; without one nothing is sent and the field says why. */
export function WithdrawForm({ disabled, sending, onSubmit, onCancel }: WithdrawFormProps) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const ids = useId()
  const titleId = `${ids}-title`
  const errorId = `${ids}-error`
  const countId = `${ids}-count`

  return (
    <form
      className="hs-form"
      aria-labelledby={titleId}
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        const problem = withdrawReasonError(reason)
        setError(problem)
        if (problem === null && !disabled) onSubmit(reason.trim())
      }}
      onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}
    >
      <b id={titleId} className="hs-form-title">{HOSPITAL_VI.withdraw.title}</b>
      <p className="hs-form-body">{HOSPITAL_VI.withdraw.body}</p>
      <label className="sf-field">
        {HOSPITAL_VI.withdraw.reason}
        <textarea
          // Opened by a button press: the field takes focus.
          autoFocus
          rows={3}
          value={reason}
          maxLength={REASON_MAX_LENGTH}
          required
          aria-invalid={error !== null}
          aria-describedby={`${countId}${error ? ` ${errorId}` : ''}`}
          onChange={(e) => {
            setReason(e.target.value)
            if (error) setError(null)
          }}
        />
      </label>
      <small id={countId} className="hs-count">{HOSPITAL_VI.charCount(reason.length, REASON_MAX_LENGTH)}</small>
      {error && (
        <p id={errorId} className="sf-error" role="alert"><span className="ic"><Icon name="triangle-alert" /></span>{error}</p>
      )}
      <div className="hs-actions">
        <button type="submit" className="btn sos hs-btn" disabled={disabled}>
          {sending ? HOSPITAL_VI.actions.sending : HOSPITAL_VI.withdraw.submit}
        </button>
        <button type="button" className="btn soft hs-btn" onClick={onCancel}>{HOSPITAL_VI.actions.cancel}</button>
      </div>
    </form>
  )
}
