'use client'

import { Icon } from '@/components/ui/Icon'
import { TableScroll } from '@/components/ui/TableScroll'
import { dayCell, totalCell, type CellView } from './cells'
import { GOV_VI } from './governmentText'
import { COUNT_FIELDS, DAY_FIELDS, type AreaSummary, type DayKey } from './governmentTypes'
import { dayText } from './range'

export interface AreaTableProps {
  readonly area: AreaSummary
  /** The range of the response, for the caption. */
  readonly from: DayKey
  readonly to: DayKey
  readonly minEnrolledPerArea: number
}

/** One cell's content: the text, or a symbol for the eye plus words for a screen reader. */
function CellContent({ view }: { view: CellView }) {
  if (view.spoken === null) return view.kind === 'number' ? <>{view.text}</> : <span className={`sfg-mark is-${view.kind}`}>{view.text}</span>
  return (
    <>
      <span className={`sfg-mark is-${view.kind}`} aria-hidden="true">{view.text}</span>
      <span className="sf-sr">{view.spoken}</span>
    </>
  )
}

/**
 * One area: a table with a row per day and a totals row, or one line when the area is hidden. Every figure is the
 * backend's (cells.ts); nothing here counts.
 */
export function AreaTable({ area, from, to, minEnrolledPerArea }: AreaTableProps) {
  const titleId = `sfgArea-${area.areaId}`
  return (
    <section className={`glass card c12 sfg-area${area.hidden ? ' is-hidden' : ''}`} aria-labelledby={titleId} data-area={area.areaId}>
      <div className="ch">
        <span className="li"><span className="ic"><Icon name="map-pin" /></span></span>
        <h3 id={titleId} className="sfg-area-name">{area.areaName}</h3>
      </div>
      {area.hidden ? (
        <p className="sfg-hidden">
          <span className="ic"><Icon name="lock" /></span>
          <span>
            <b>{GOV_VI.hiddenArea}.</b>{' '}
            {area.hiddenReason !== null && GOV_VI.hiddenReason[area.hiddenReason](minEnrolledPerArea)}
          </span>
        </p>
      ) : (
        <TableScroll label={area.areaName}>
          <table className="sfg-table">
            <caption className="sf-sr">{GOV_VI.caption(area.areaName, dayText(from), dayText(to))}</caption>
            <thead>
              <tr>
                <th scope="col">{GOV_VI.columns.date}</th>
                {DAY_FIELDS.map((f) => <th key={f} scope="col" className="sfg-num">{GOV_VI.columns[f]}</th>)}
              </tr>
            </thead>
            <tbody>
              {area.days.length === 0 && (
                <tr><td colSpan={DAY_FIELDS.length + 1} className="sfg-nodays">{GOV_VI.noDays}</td></tr>
              )}
              {area.days.map((d) => (
                <tr key={d.date} className={d.computed ? undefined : 'is-pending'}>
                  <th scope="row">{dayText(d.date)}</th>
                  {DAY_FIELDS.map((f) => {
                    const view = dayCell(d, f)
                    return <td key={f} className="sfg-num" data-kind={view.kind}><CellContent view={view} /></td>
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="sfg-total">
                <th scope="row">{GOV_VI.totalRow}</th>
                {COUNT_FIELDS.map((f) => {
                  const total = area.totals[f]
                  return (
                    <td key={f} className="sfg-num" data-at-least={total.atLeast || undefined}>
                      <CellContent view={totalCell(total)} />
                    </td>
                  )
                })}
                <td className="sfg-num"><span className="sf-sr">{GOV_VI.noTotal}</span></td>
              </tr>
            </tfoot>
          </table>
        </TableScroll>
      )}
    </section>
  )
}
