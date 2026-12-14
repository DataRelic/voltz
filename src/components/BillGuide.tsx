import { useRef, useState } from 'react'
import {
  annualBill,
  initialQuarter,
  maxUsage,
  maxGasUsage,
  quarters,
  survey,
  surveyMonth,
  usageSource,
  typicalUsage,
  typicalUsageSource,
  type Fuel,
} from '../../shared/bills.ts'
import { billDates, money, num } from '../format.ts'
import { useVoltz } from '../session.tsx'
import { Kicker, LineItem, More, Tabs } from './Atoms.tsx'
import { Outside } from './Sources.tsx'

const quantity = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })

function BillHistory({ fuel }: { fuel: Fuel }) {
  const { bill } = useVoltz()
  const { year } = bill
  const meter = bill[fuel]
  const { actual } = meter
  const past = bill.past?.[fuel]
  const max = fuel === 'gas' ? maxGasUsage : maxUsage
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
  const ready = !invalid && values?.every((s) => s !== '') && sum <= max
  return (
    <>
      <h3 ref={heading} tabIndex={-1} aria-live="polite">
        Last 12 months · {money(past.total)}
      </h3>
      <p>
        <b>{billDates(year.start, year.end)}</b>. Each period uses the prices in force at the time.{' '}
        {actual
          ? 'We used the kWh you entered for each period.'
          : 'We estimate that this home used ' +
            (fuel === 'gas' ? '70% of its gas' : '60% of its electricity') +
            ' from October to March.'}
      </p>
      {values ? (
        <form
          className="bill-editor"
          autoComplete="off"
          method="dialog"
          onSubmit={(event) => {
            event.preventDefault()
            if (!ready) return
            meter.setPeriods(values.map(Number))
            bill.setShowPast(true)
            finishEditing()
          }}
        >
          <p>
            Enter the <b>kWh used</b> between each pair of dates. Round to whole kWh.{' '}
            {fuel === 'gas'
              ? 'Copy kWh from your gas bills. Gas meters usually show cubic metres or cubic feet, which your supplier converts to kWh.'
              : 'For an electricity meter in kWh, subtract the starting reading from the ending one.'}
          </p>
          {past.periods.map((p, i) => (
            <label key={p.start}>
              {billDates(p.start, p.end)}
              <span>
                <input
                  autoFocus={i === 0}
                  autoComplete="off"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  max={max}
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
                {sum > max
                  ? 'The calculator supports up to ' + num(max) + ' kWh a year.'
                  : 'We’ll use this total for all comparisons.'}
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
            These figures stay in this tab. Changing the yearly use or starting a new UK day resets the
            split. Choose Reset bill on Bills or reload the page to clear both fuels and your region.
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
              <button type="button" onClick={() => meter.setUsage(meter.usage)}>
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

function RegionalRates() {
  const { bill: b } = useVoltz()
  const { shown, gb, rows, historical, region } = b
  const gap = shown.total - gb.total
  return (
    <>
      <h3>Why do prices vary by area?</h3>
      <p>
        {historical ? 'Over the last 12 months' : 'For a year at ' + b.label},{' '}
        {region === 'GB' ? (
          <>
            the same home would pay <b>{money(rows[0].total - rows.at(-1)!.total)} more</b> in{' '}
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
        )}{' '}
        Suppliers buy electricity in one market across Great Britain. The cost of getting energy to
        homes varies by area. Ofgem allows for local network costs when setting the cap.
      </p>
    </>
  )
}

function Rates() {
  const { bill } = useVoltz()
  const { withGas, year, region, shown } = bill
  const [selected, setSelected] = useState<'Electricity' | 'Mains gas'>('Electricity')
  const fuel = selected === 'Mains gas' && withGas ? 'gas' : 'electricity'
  const { usage } = bill[fuel]
  return (
    <>
      {withGas && (
        <Tabs
          label="Choose a fuel"
          items={['Electricity', 'Mains gas']}
          selected={selected}
          change={setSelected}
        />
      )}
      <Kicker>
        {shown.name} · {fuel === 'gas' ? 'Gas' : 'Electricity'} · {num(usage)} kWh a year
      </Kicker>
      <BillHistory key={fuel + year?.end} fuel={fuel} />
      <h3>What if one price lasted a year?</h3>
      <p>
        These are the prices for {fuel} on a standard variable tariff paid by Direct Debit. We multiply{' '}
        {num(usage)} kWh by the unit price and add 365 daily standing charges. Ofgem usually sets new
        rates every three months.
      </p>
      {quarters.map((q, i) => {
        const row = annualBill(region, usage, i, fuel)
        return (
          <LineItem
            key={q.start}
            label={q.label}
            note={row.unit.toFixed(2) + 'p/kWh + ' + row.standing.toFixed(2) + 'p/day'}
            value={money(row.total) + ' a year'}
          />
        )
      })}
      {withGas && <p>The map and both headline figures add electricity and mains gas together.</p>}
      <RegionalRates />
      <h3>Which rates do we use?</h3>
      <p>
        The GB example uses Ofgem’s average rates across England, Scotland and Wales. For each region we
        use the annual cost at zero use to find the daily charge, then divide the extra cost at Ofgem’s
        example usage by the number of units. Map boundaries are approximate.
      </p>
      <p>
        Prices include applicable VAT. Gas includes 5%. The rate for electricity fell from 5% to 0% in
        October 2026 and is due to stay at 0% through June 2027.
      </p>
      <Outside href={usageSource}>Government estimates of seasonal energy use</Outside>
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

function Estimate() {
  const v = useVoltz()
  const b = v.bill
  const { past, previous, projected, priorYear, year, withGas } = b
  const change =
    past && previous ? (Math.round(past.total * 100) - Math.round(previous.total * 100)) / 100 : 0
  return (
    <>
      <Kicker>
        {b.shown.name} rates · {withGas ? 'Electricity and mains gas' : 'Electricity only'}
      </Kicker>
      <p>
        One home using <b>{num(b.electricity.usage)} kWh of electricity</b>
        {withGas && (
          <>
            {' '}
            and <b>{num(b.gas.usage)} kWh of gas</b>
          </>
        )}{' '}
        a year, on a standard variable tariff paid by Direct Debit. A kWh is one unit on your bill.
      </p>
      {previous && priorYear && (
        <LineItem
          label="Year before"
          note={billDates(priorYear.start, priorYear.end)}
          value={money(previous.total)}
        />
      )}
      {past && year && (
        <LineItem
          label="Last 12 months"
          note={billDates(year.start, year.end)}
          value={money(past.total)}
          colour="var(--in)"
        />
      )}
      <LineItem
        label={'A year at ' + b.label}
        note="If rates stayed the same for 365 days"
        value={money(projected.total)}
      />
      <p>
        {previous && (
          <>
            <b>
              {change === 0
                ? 'The two years cost the same.'
                : 'The last 12 months cost ' +
                  money(Math.abs(change)) +
                  (change > 0 ? ' more' : ' less') +
                  ' than the year before.'}
            </b>{' '}
            We used the same consumption in both years to show how prices changed.{' '}
          </>
        )}
        {past && (
          <>
            We use each period’s rates and assume higher winter use unless you enter your own
            figures.{' '}
          </>
        )}
        Monthly figures divide a year’s cost by 12. Your Direct Debit can also reflect your account
        balance and expected use.
      </p>
      <More onClick={() => v.open('rates')}>Check prices and enter your kWh</More>
      <h3>What’s included?</h3>
      <p>
        Your supplier charges for each kWh you use, plus a standing charge for every day you’re
        connected. These prices already cover wholesale energy, networks, government schemes, supplier
        costs and profit, and any VAT. The cap limits rates. Using more still costs more.
      </p>
      <More onClick={() => v.explain('Your bill')}>Where does the money go?</More>
      <h3>How can gas raise my electricity bill?</h3>
      <p>
        When Britain needs a gas power station to meet demand, its fuel cost can set the wholesale price
        of electricity. Suppliers often buy months ahead, so a change can take time to reach you. The
        power station’s fuel is already part of the electricity price.
      </p>
      <p>
        {withGas
          ? 'We add a separate gas bill for heating, cooking or hot water, including its own daily charge.'
          : 'This estimate excludes gas used at home. Choose “Include mains gas” to add your own gas use and a separate daily charge.'}
      </p>
      <Outside href="https://www.ofgem.gov.uk/blog/wholesale-energy-costs-and-your-bills">
        Ofgem · How wholesale prices reach your bill
      </Outside>
      <RegionalRates />
    </>
  )
}

function Spending() {
  const { bill, clock } = useVoltz()
  const { latest, previous, source } = survey
  const quarter = initialQuarter(new Date(clock))
  const example = annualBill('GB', typicalUsage.electricity, quarter)
  const hundred = 10 * Math.round((10 * (1200 - example.fixed)) / example.unit)
  const scale = Math.max(...[latest, previous].map((row) => row.electricity + row.gas))
  return (
    <>
      <Kicker>Office for National Statistics · UK households</Kicker>
      <h3>What did households actually spend?</h3>
      <p>
        From April {latest.yearEnding - 1} to March {latest.yearEnding}, UK households reported spending{' '}
        <b>{money(latest.electricity)} a week on electricity</b> on average. That works out at{' '}
        <b>{money(surveyMonth(latest.electricity))} a month</b> or{' '}
        <b>{money(latest.electricity * 52, 0)} a year</b>.
      </p>
      <div className="survey-chart" role="group" aria-label="Average spending per household per month">
        {[latest, previous].map((row) => (
          <div key={row.label}>
            <div className="survey-caption">
              <span>{row.label}</span>
              <b>{money(surveyMonth(row.electricity + row.gas))}/mo</b>
            </div>
            <div className="survey-bar" aria-hidden="true">
              <i style={{ width: (row.electricity / scale) * 100 + '%' }} />
              <i style={{ width: (row.gas / scale) * 100 + '%' }} />
            </div>
            <div className="survey-values">
              <span>Electricity {money(surveyMonth(row.electricity))}</span>
              <span>Gas {money(surveyMonth(row.gas))}</span>
            </div>
          </div>
        ))}
      </div>
      <p>
        The survey averages <b>all UK households</b>, including Northern Ireland and homes with no mains
        gas. We add the two weekly averages before rounding, then multiply by 52 and divide by 12. These
        are historical survey estimates.
      </p>
      <Outside href={source}>ONS · Family spending, workbook 1, table A1</Outside>
      <h3>Why does the calculator give a different figure?</h3>
      <p>
        It applies Great Britain’s capped rates to <b>one chosen household</b>. Ofgem uses the middle
        household’s consumption to set the starting example. The survey covers different homes, levels
        of use and tariffs in an earlier year.
      </p>
      {bill.retail && (
        <>
          <p>
            These monthly electricity estimates hold today’s GB average rates steady for a year at{' '}
            {example.unit.toFixed(2)}p per kWh plus {example.standing.toFixed(2)}p per day.
          </p>
          {[typicalUsage.electricity, 3400, hundred].map((kwh, i) => (
            <LineItem
              key={i}
              label={num(kwh) + ' kWh a year'}
              note={['Ofgem’s typical use', 'Government bill comparison', 'About £100 a month'][i]}
              value={money(annualBill('GB', kwh, quarter).total / 12) + '/mo'}
            />
          ))}
          <p>
            Use your annual electricity and gas kWh from your supplier’s statement to compare your own
            home.
          </p>
          <Outside href={typicalUsageSource}>Ofgem · Typical household consumption</Outside>
          <Outside href="https://www.gov.uk/government/statistical-data-sets/annual-domestic-energy-price-statistics">
            DESNZ · Annual bill comparisons at fixed usage
          </Outside>
        </>
      )}
    </>
  )
}

const pages = { 'Your estimate': 'bills', 'UK spending': 'spending', 'Rates & usage': 'rates' } as const
export function Bills() {
  const v = useVoltz()
  const selected =
    v.dialog === 'rates' ? 'Rates & usage' : v.dialog === 'spending' ? 'UK spending' : 'Your estimate'
  return (
    <>
      <Tabs
        label="Household bill guide"
        items={Object.keys(pages) as (keyof typeof pages)[]}
        selected={selected}
        change={(page) => v.open(pages[page])}
      />
      {v.dialog === 'rates' ? <Rates /> : v.dialog === 'spending' ? <Spending /> : <Estimate />}
    </>
  )
}
