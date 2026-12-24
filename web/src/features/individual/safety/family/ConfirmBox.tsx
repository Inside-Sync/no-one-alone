'use client'

import { useId } from 'react'

export interface ConfirmAction {
  readonly key: string
  readonly label: string
  readonly onSelect: () => void
}

export interface ConfirmBoxProps {
  readonly title: string
  readonly body: string
  /** One or more ways to go ahead (cancelling a hospital request offers one per reason). */
  readonly actions: readonly ConfirmAction[]
  readonly cancelLabel: string
  readonly onCancel: () => void
  /** `danger`: it cancels a hospital or its car; the safe choice takes focus and the go-ahead buttons are red. */
  readonly tone: 'plain' | 'danger'
}

/**
 * An inline confirmation step that a keyboard and a screen reader can use: an `alertdialog` named by its title and
 * described by its body, focus on the safe choice for a destructive step (else on the go-ahead), Escape steps back.
 * The caller puts focus back on the button that opened it.
 */
export function ConfirmBox({ title, body, actions, cancelLabel, onCancel, tone }: ConfirmBoxProps) {
  const ids = useId()
  const titleId = `${ids}-title`
  const bodyId = `${ids}-body`
  const danger = tone === 'danger'
  return (
    <div
      className={`fm-confirm${danger ? ' is-danger' : ''}`}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onCancel()
      }}
    >
      <b id={titleId} className="fm-confirm-title">{title}</b>
      <p id={bodyId} className="fm-confirm-body">{body}</p>
      <div className="fm-confirm-actions">
        {actions.map((a, index) => (
          <button
            key={a.key}
            type="button"
            className={danger ? 'btn sos' : 'btn'}
            // Opened by a button press: focus moves into the box.
            autoFocus={!danger && index === 0}
            onClick={a.onSelect}
          >
            {a.label}
          </button>
        ))}
        <button type="button" className="btn soft" autoFocus={danger} onClick={onCancel}>{cancelLabel}</button>
      </div>
    </div>
  )
}
