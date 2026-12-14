import { useRef, useState } from 'react'
import { annualBill, maxUsage, quarters, usageSource } from '../../shared/bills.ts'
import { billDates, money, num } from '../format.ts'
import { useVoltz } from '../session.tsx'
import { Kicker, LineItem, More } from './Atoms.tsx'
import { Outside } from './Sources.tsx'

const quantity = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })

function BillHistory() {
  const { bill } = useVoltz()
  const { past, actual, year } = bill
  const [values, setValues] = useState<string[]>()
  const heading = useRef<HTMLHeadingElement>(null)
  function finishEditing() {
    setValues(undefined)
    heading.current?.focus({ preventScroll: true })
    heading.current?.closest('dialog')?.scrollTo({ top: 0 })
  }
  if (!past || !year)
    return <p>We need published rates for every day before we can estimate the last 12 months.</p>
  const sum = values?.reduce((total, s) => total + Number(s), 0) ?? 0
  const invalid = values?.some((s) => Number(s) < 0 || !Number.isInteger(Number(s)))
  const ready = !invalid && values?.every((s) => s !== '') && sum <= maxUsage
  return (
    <>
      <h3 ref={heading} tabIndex={-1} aria-live="polite">
        Last 12 months · {money(past.total)}
      </h3>
      <p>
        <b>{billDates(year.start, year.end)}</b>. We used the unit price and daily charge that applied
        during each period.{' '}
        {actual
          ? 'We used the kWh you entered for each period.'
          : 'We estimate that this home used 60% of its electricity from October to March and 40% from April to September.'}
      </p>
      {values ? (
        <form
          className="bill-editor"
          onSubmit={(event) => {
            event.preventDefault()
            if (!ready) return
            bill.setPeriods(values.map(Number))
            finishEditing()
          }}
        >
          <p>
            Enter the <b>kWh used</b> between each pair of dates. If you have meter readings, subtract
            the starting reading from the ending one. Round to whole kWh.
          </p>
          {past.periods.map((p, i) => (
            <label key={p.start}>
              {billDates(p.start, p.end)}
              <span>
                <input
                  autoFocus={i === 0}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  max={maxUsage}
                  required
                  value={values[i]}
                  onChange={(e) => setValues(values.with(i, e.target.value))}
                />{' '}
                kWh
              </span>
            </label>
          ))}
          <p aria-live="polite">
            {invalid ? (
              'Use whole kWh of zero or more for each period.'
            ) : (
              <>
                <b>{num(sum)} kWh</b> in total.{' '}
                {sum > maxUsage
                  ? 'The calculator supports up to 15,000 kWh a year.'
                  : 'Both estimates will use this total.'}
              </>
            )}
          </p>
          <div className="bill-actions">
            <button type="submit" disabled={!ready}>
              Apply my usage
            </button>
            <button type="button" onClick={finishEditing}>
              Cancel
            </button>
          </div>
          <p>
            These figures stay in this tab. Changing the yearly use, refreshing the page or starting a
            new UK day resets the split.
          </p>
        </form>
      ) : (
        <>
          <div className="bill-actions">
            <button
              type="button"
              onClick={() => setValues(actual ? actual.map(String) : past.periods.map(() => ''))}
            >
              {actual ? 'Edit my kWh' : 'Enter my kWh for each period'}
            </button>
            {actual && (
              <button type="button" onClick={() => bill.setUsage(bill.usage)}>
                Use seasonal estimate
              </button>
            )}
          </div>
          <div className="bill-history">
            {past.periods.map((p) => (
              <LineItem
                key={p.start}
                label={billDates(p.start, p.end)}
                note={
                  <>
                    {quantity.format(p.kwh)} kWh × {p.unit.toFixed(2)}p<br />
                    {p.days} {p.days === 1 ? 'day' : 'days'} × {p.standing.toFixed(2)}p
                  </>
                }
                value={money(p.total)}
              />
            ))}
            <LineItem
              label="Year’s total"
              note={num(past.kwh) + ' kWh over ' + past.days + ' days'}
              value={money(past.total)}
              colour="var(--in)"
            />
          </div>
          <p>
            We add up the full amounts before rounding for display.{' '}
            {actual ? '' : 'The seasonal estimate spreads each quarter’s use evenly across its days.'}
          </p>
        </>
      )}
    </>
  )
}

export function Bills() {
  const v = useVoltz()
  const { shown, projected, cap, region, usage, rows, gb, year, historical } = v.bill
  const gap = shown.total - gb.total
  return (
    <>
      <Kicker>
        {shown.name} rates · {num(usage)} kWh a year
      </Kicker>
      <p>
        We estimate electricity costs for <b>one household</b> on a standard variable tariff paid by
        Direct Debit, with one price all day. Each kWh is one unit of electricity. Your plan and when
        you use electricity affect your bill. Gas is separate.
      </p>
      <BillHistory key={year?.end} />
      <h3>
        A year at {v.bill.label} · {money(projected.total)}
      </h3>
      <p>
        What if {cap.label} prices stayed the same for a year? We multiply {num(usage)} units by{' '}
        {projected.unit.toFixed(2)}p and add {projected.standing.toFixed(2)}p per day for 365 days.
        Ofgem usually sets new rates every three months.
      </p>
      {quarters.map((q, i) => {
        const row = annualBill(region, usage, i)
        return (
          <LineItem
            key={q.start}
            label={q.label}
            note={row.unit.toFixed(2) + 'p/kWh + ' + row.standing.toFixed(2) + 'p/day'}
            value={money(row.total) + ' a year'}
          />
        )
      })}
      <h3>Why do prices vary by area?</h3>
      <p>
        {historical ? 'Over the last 12 months' : 'For a year at ' + v.bill.label},{' '}
        {region === 'GB' ? (
          <>
            the same home would cost <b>{money(rows[0].total - rows.at(-1)!.total)} more</b> in{' '}
            {rows[0].name} than in {rows.at(-1)!.name}.
          </>
        ) : (
          <>
            this home in {shown.name} would pay{' '}
            <b>
              {Math.abs(gap) < 0.005
                ? 'the same as'
                : money(Math.abs(gap)) + (gap > 0 ? ' more' : ' less') + ' than'}
            </b>{' '}
            at GB average rates.
          </>
        )}
      </p>
      <p>
        Suppliers buy electricity in one market across Great Britain, even if you live next to a wind
        farm. The cost of getting power to homes varies by area. Ofgem takes local network costs into
        account when setting the cap.
      </p>
      <More onClick={() => v.explain('Your bill')}>Where does the money go?</More>
      <h3>Which rates do we use?</h3>
      <p>
        The GB example uses Ofgem’s average prices across England, Scotland and Wales. Actual household
        bills vary. For each region we use Ofgem’s yearly cost at zero use to find the daily charge. We
        divide the extra cost at its example usage by the number of units to find the price per kWh.
      </p>
      <p>
        The figures include 5% VAT through September 2026. The temporary 0% rate applies from October
        2026 to June 2027. Map boundaries are approximate.
      </p>
      <Outside href={usageSource}>Government estimates of seasonal electricity use</Outside>
      <Outside href="https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-unit-rates-and-standing-charges">
        Ofgem rates and charges
      </Outside>
      <Outside href="https://www.gov.uk/guidance/vat-on-fuel-and-power-notice-70119">
        HMRC electricity VAT
      </Outside>
      <Outside href="https://www.gov.uk/government/publications/review-of-electricity-market-arrangements-rema-summer-update-2025/review-of-electricity-market-arrangements-rema-summer-update-2025-accessible-webpage">
        GB electricity market arrangements
      </Outside>
    </>
  )
}
