import { Icon } from '@/components/ui/Icon'
import { shortTime } from '../../incident'
import { CaseFlags, StateTag, WaitingActions } from '../CaseCard'
import { DetailActions } from '../CaseDetail'
import { isHeld } from '../hospitalRules'
import { HOSPITAL_VI } from '../hospitalText'
import type { AccountCase, CaseDesk } from './accountCase'
import { ACCOUNT_MAP_VI } from './accountMapText'

/** Under a person with an alert: where the case stands and this hospital's next steps, the same buttons as in the lists. */
export function AccountCasePanel({ name, view, desk }: { name: string; view: AccountCase; desk: CaseDesk }) {
  const T = ACCOUNT_MAP_VI.request
  if (view.kind === 'taken') {
    return (
      <p className="am-case am-taken">
        <span className="ic"><Icon name="ambulance" /></span>{T.taken(view.hospital, shortTime(view.acceptedAt))}
      </p>
    )
  }
  if (view.kind !== 'case') return <p className="am-case hs-neutral">{T[view.kind]}</p>

  const { c } = view
  const sending = desk.pending?.caseId === c.caseId ? desk.pending.action : null
  return (
    <div className="am-case" role="group" aria-label={T.group(name)}>
      <div><StateTag c={c} /></div>
      <CaseFlags c={c} />
      {c.state === null && <p className="hs-neutral">{HOSPITAL_VI.card.unknownState}</p>}
      {c.state === 'OPEN' && (
        <WaitingActions
          caseId={c.caseId}
          disabled={desk.pending !== null || desk.locked}
          sending={sending}
          onAccept={() => desk.onAction(c.caseId, { action: 'accept' })}
          onDecline={(reason) => desk.onAction(c.caseId, { action: 'decline', reason })}
        />
      )}
      {isHeld(c.state) && (
        <>
          <DetailActions key={c.state} c={c} pending={desk.pending} locked={desk.locked} onAction={(input) => desk.onAction(c.caseId, input)} />
          <button type="button" className="btn soft hs-btn" onClick={() => desk.onOpen(c.caseId)}>
            <span className="ic"><Icon name="right" /></span>{T.open}
          </button>
        </>
      )}
    </div>
  )
}
