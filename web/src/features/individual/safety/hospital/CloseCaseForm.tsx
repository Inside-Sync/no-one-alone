'use client'

import { useId, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { HOSPITAL_VI } from './hospitalText'
import { DISPOSITIONS, type Disposition } from './hospitalTypes'

export interface CloseCaseFormProps {
  readonly disabled: boolean
  readonly sending: boolean
  readonly onSubmit: (disposition: Disposition) => void
  readonly onCancel: () => void
}

/** "Đóng ca": one of three results (required). No note field: the backend does not store one. */
export function CloseCaseForm({ disabled, sending, onSubmit, onCancel }: CloseCaseFormProps) {
  const [disposition, setDisposition] = useState<Disposition | null>(null)
  const [missing, setMissing] = useState(false)
  const ids = useId()
  const titleId = `${ids}-title`
  const errorId = `${ids}-error`

  return (
    <form
      className="hs-form"
      aria-labelledby={titleId}
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (disposition === null) { setMissing(true); return }
        if (!disabled) onSubmit(disposition)
      }}
      onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}
    >
      <b id={titleId} className="hs-form-title">{HOSPITAL_VI.close.title}</b>
      <fieldset className="hs-choices" aria-invalid={missing} aria-describedby={missing ? errorId : undefined}>
        <legend>{HOSPITAL_VI.close.legend}</legend>
        {DISPOSITIONS.map((d, i) => (
          <label key={d} className={`hs-choice${disposition === d ? ' is-checked' : ''}`}>
            <input
              type="radio"
              name={`${ids}-disposition`}
              value={d}
              checked={disposition === d}
              // Opened by a button press: the first choice takes focus.
              autoFocus={i === 0}
              onChange={() => { setDisposition(d); setMissing(false) }}
            />
            {HOSPITAL_VI.disposition[d]}
          </label>
        ))}
      </fieldset>
      {missing && (
        <p id={errorId} className="sf-error" role="alert"><span className="ic"><Icon name="triangle-alert" /></span>{HOSPITAL_VI.close.missing}</p>
      )}
      <div className="hs-actions">
        <button type="submit" className="btn hs-btn hs-primary" disabled={disabled}>
          {sending ? HOSPITAL_VI.actions.sending : HOSPITAL_VI.close.submit}
        </button>
        <button type="button" className="btn soft hs-btn" onClick={onCancel}>{HOSPITAL_VI.actions.cancel}</button>
      </div>
    </form>
  )
}
