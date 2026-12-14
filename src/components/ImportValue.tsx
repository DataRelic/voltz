import { ChevronRight } from 'lucide-react'
import { useVoltz } from '../session.tsx'
import { atTime, money, zone } from '../format.ts'

export function ImportValue() {
  const { hour, savedHour, explain } = useVoltz()
  const value = hour
    ? Math.abs(hour.imports) >= 1e6
      ? money(hour.imports / 1e6, 2) + 'm'
      : money(hour.imports, 0)
    : '—'
  const ending = hour ? atTime(hour.end) + ' ' + zone(hour.end) : ''
  const title = hour
    ? 'Estimated value of electricity imported into Britain at GB wholesale prices for the hour ending ' +
      ending +
      '. Why is electricity so expensive?'
    : 'Waiting for a full hour of import readings and prices. Why is electricity so expensive?'
  return (
    <button
      type="button"
      className={'import-badge' + (savedHour ? ' old' : '')}
      onClick={() => explain()}
      title={title}
      aria-haspopup="dialog"
    >
      <span className="import-total">
        <small>
          {savedHour ? (
            '1h imports · saved'
          ) : (
            <>
              <span>Est. </span>imports · 1h
            </>
          )}
        </small>
        <b>
          {hour && <span aria-hidden="true">≈</span>}
          {value}
        </b>
      </span>
      <span className="import-why">
        Why?
        <ChevronRight size={13} strokeWidth={2.25} />
      </span>
      <span className="sr">{title}</span>
    </button>
  )
}
