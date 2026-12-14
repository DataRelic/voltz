import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronRight, RotateCcw } from 'lucide-react'
import {
  maxGasUsage,
  maxUsage,
  names,
  quarters,
  regions,
  survey,
  surveyMonth,
  type Fuel,
} from '../../shared/bills.ts'
import { billDates, clamp, money, num } from '../format.ts'
import { useVoltz } from '../session.tsx'
import { css, HeroHeading, Kicker, LineItem, More, PanelHeading } from '../components/Atoms.tsx'

export function heatColour(index: number) {
  const stops = [
    [251, 155, 97],
    [220, 162, 183],
    [148, 149, 231],
    [85, 173, 237],
    [77, 239, 201],
  ]
  const t = clamp(index / (regions.length - 1), 0, 1) * 4
  const i = Math.min(3, Math.floor(t))
  return (
    'rgb(' + stops[i].map((s, k) => Math.round(s + (stops[i + 1][k] - s) * (t - i))).join(',') + ')'
  )
}
function BillAmount({ total }: { total: number }) {
  const [whole, pence] = money(total).split('.')
  return (
    <span className={'bill-amount' + (total >= 10000 ? ' large' : '')}>
      <strong>
        {whole}
        <small>.{pence}</small>
      </strong>
      <span>{money(total / 12)}/month</span>
    </span>
  )
}

export function BillSummary() {
  const { bill: b, open, resetMap } = useVoltz()
  const { past, projected, shown, year, historical, withGas } = b
  const electricity = shown.electricity
  const usage = b.electricity.usage
  const surveyCost = surveyMonth(survey.latest.electricity + (withGas ? survey.latest.gas : 0))
  const difference = past ? (Math.round(projected.total * 100) - Math.round(past.total * 100)) / 100 : 0
  const rank = b.rows.findIndex((x) => x.region === b.region)
  const color = b.region === 'GB' ? 'var(--in)' : heatColour(rank)
  return (
    <>
      <div className="main-stat" id="household-estimate" tabIndex={-1}>
        {b.hasEntries && (
          <button
            type="button"
            className="reset-bill text-button"
            title="Clear both fuels, all usage entries and your region. Restore the example household."
            onClick={() => {
              b.reset()
              resetMap()
              document.getElementById('household-estimate')?.focus({ preventScroll: true })
            }}
          >
            <RotateCcw size={13} aria-hidden="true" /> Reset bill
          </button>
        )}
        <Kicker>{shown.name} rates</Kicker>
        <section className="hero">
          <HeroHeading
            label={withGas ? 'Electricity + gas bill' : 'Home electricity bill'}
            guide="bills"
          />
          <p className="reading-context">
            {withGas ? (
              <>
                One home using <strong>{num(usage)} kWh</strong> of electricity and{' '}
                <strong>{num(b.gas.usage)} kWh</strong> of gas a year.
              </>
            ) : (
              <>
                Estimate for <strong>one household</strong> using <strong>{num(usage)} kWh</strong> a
                year. Electricity only.
              </>
            )}
          </p>
          <div
            className="bill-options"
            role="group"
            aria-label="Choose which bill to show on the map"
            style={css({ '--accent': color })}
          >
            {past && year ? (
              <button
                className="bill-past"
                aria-pressed={historical}
                onClick={() => b.setShowPast(true)}
              >
                <span>
                  Last 12 months<small>{billDates(year.start, year.end, true)}</small>
                </span>
                <BillAmount total={past.total} />
              </button>
            ) : (
              <p className="note">
                Last 12 months unavailable. We need a full year of published rates.
              </p>
            )}
            <button
              className="bill-projection"
              aria-pressed={!historical}
              onClick={() => b.setShowPast(false)}
            >
              <span>
                {b.current ? 'At today’s prices' : b.period}
                <small>{b.current ? 'For a full year' : 'Rates held for a year'}</small>
              </span>
              <BillAmount total={projected.total} />
            </button>
          </div>
          {past && (
            <div className="bill-delta" aria-live="polite">
              {difference === 0 ? (
                'Both estimates are the same.'
              ) : (
                <>
                  {difference > 0 ? (
                    <ArrowUp size={15} aria-hidden="true" />
                  ) : (
                    <ArrowDown size={15} aria-hidden="true" />
                  )}
                  {money(Math.abs(difference))} {difference > 0 ? 'more' : 'less'} at {b.label}
                </>
              )}
            </div>
          )}
        </section>
        <button className="survey-link" aria-haspopup="dialog" onClick={() => open('spending')}>
          <span>
            UK survey average
            <small>
              {withGas ? 'Electricity + gas' : 'Electricity'} · {survey.latest.short}
            </small>
          </span>
          <b>
            {money(surveyCost)}
            <small>/mo</small>
          </b>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="bill-detail division">
        <PanelHeading>
          {historical ? 'Last 12 months' : b.current ? 'A year at today’s prices' : b.period + ' rates'}
        </PanelHeading>
        <div className="flow-bar">
          <i
            style={{
              width: (100 * (withGas ? electricity.total : electricity.energy)) / shown.total + '%',
            }}
          />
          <b />
        </div>
        {shown.gas ? (
          <>
            <LineItem
              label="Electricity"
              note={money(electricity.total / 12) + '/mo incl. daily charge'}
              value={money(electricity.total)}
              colour="var(--in)"
            />
            <LineItem
              label="Mains gas"
              note={money(shown.gas.total / 12) + '/mo incl. daily charge'}
              value={money(shown.gas.total)}
              colour="var(--out)"
            />
          </>
        ) : (
          <>
            <LineItem
              label="Electricity used"
              note={
                num(usage) +
                ' kWh' +
                (historical
                  ? usage > 0
                    ? ' · ' + ((electricity.energy * 100) / usage).toFixed(2) + 'p on average'
                    : ''
                  : ' × ' + projected.electricity.unit.toFixed(2) + 'p')
              }
              value={money(electricity.energy)}
              colour="var(--in)"
            />
            <LineItem
              label="Fixed daily charge"
              note={
                electricity.days +
                ' days' +
                (historical
                  ? ' · ' + ((electricity.fixed * 100) / electricity.days).toFixed(2) + 'p on average'
                  : ' × ' + projected.electricity.standing.toFixed(2) + 'p')
              }
              value={money(electricity.fixed)}
              colour="var(--out)"
            />
          </>
        )}
      </div>
      <div className="bill-bottom">
        <p className="note">
          {usage === 0 || (withGas && !b.gas.usage)
            ? 'A daily charge applies even if you use no ' + (usage === 0 ? 'electricity.' : 'gas.')
            : 'Ofgem’s Direct Debit rates include network costs, levies, supplier costs and any VAT.'}
        </p>
        <More onClick={() => open('rates')}>
          {past
            ? 'See past rates and ' +
              (b.electricity.actual || (withGas && b.gas.actual) ? 'edit' : 'enter') +
              ' your kWh'
            : 'See rates and charges'}
        </More>
      </div>
    </>
  )
}

export function BillRanking() {
  const v = useVoltz()
  const { rows, historical, current, period } = v.bill
  function chooseRegion(region: string) {
    v.bill.setRegion(region)
    v.resetMap()
    // On narrow screens the comparison list sits below the map and bill.
    if (window.innerWidth <= 960) {
      document.getElementById('household-estimate')?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: v.motion ? 'smooth' : 'instant' })
    }
  }
  return (
    <section className="bill-ranking">
      <PanelHeading
        action={
          <button
            className="text-button"
            aria-pressed={v.bill.region === 'GB'}
            onClick={() => chooseRegion('GB')}
          >
            GB average rates
          </button>
        }
      >
        Regions
      </PanelHeading>
      <div className="caption">
        <span>{v.bill.withGas ? 'Power + gas' : 'Electricity'}</span>
        <span>
          {historical
            ? 'Last 12 months'
            : current
              ? 'Year at today’s prices'
              : 'Year at ' + period + ' rates'}
        </span>
      </div>
      {rows.map((r, i) => (
        <button
          key={r.region}
          className="bill-row"
          title={
            r.name +
            ' · ' +
            money(r.total) +
            (historical ? ' over the last 12 months' : ' for a year at ' + v.bill.label)
          }
          aria-pressed={r.region === v.bill.region}
          onClick={() => chooseRegion(r.region)}
          style={css({ '--accent': heatColour(i) })}
        >
          <i />
          <span>{names[r.region]}</span>
          <strong>{money(r.total, 0)}</strong>
        </button>
      ))}
    </section>
  )
}

function YearlyUse({ fuel }: { fuel: Fuel }) {
  const { bill } = useVoltz()
  const meter = bill[fuel]
  const [input, setInput] = useState<string>()
  const max = fuel === 'gas' ? maxGasUsage : maxUsage
  function enter(value: string) {
    setInput(value)
    if (value.trim() !== '' && Number.isFinite(Number(value)))
      meter.setUsage(clamp(Math.round(Number(value)), 0, max))
  }
  return (
    <span>
      <input
        id={fuel === 'gas' ? 'gas-kwh' : 'kwh'}
        autoComplete="off"
        aria-label={fuel === 'gas' ? 'Yearly gas use in kWh' : 'Yearly electricity use in kWh'}
        value={input ?? meter.usage}
        inputMode="numeric"
        type="number"
        step={1}
        min={0}
        max={max}
        onChange={(e) => enter(e.target.value)}
        onBlur={() => setInput(undefined)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      {fuel === 'gas' ? 'kWh/yr' : 'kWh'}
    </span>
  )
}

export function BillControls() {
  const v = useVoltz()
  const { electricity, withGas, setWithGas } = v.bill
  return (
    <section
      className="timeline bill-controls"
      aria-label="Household energy cost inputs"
      onPointerDownCapture={v.interrupt}
      onKeyDownCapture={v.interrupt}
    >
      <div className="usage-entry">
        <label htmlFor="kwh" className="kicker">
          Electricity / yr
        </label>
        <YearlyUse fuel="electricity" />
      </div>
      <div className="slider-block">
        <input
          type="range"
          autoComplete="off"
          min={0}
          max={maxUsage}
          step={1}
          value={electricity.usage}
          aria-label="Annual electricity use in kWh"
          onChange={(e) => electricity.setUsage(Number(e.target.value))}
          style={css({ '--percent': (electricity.usage / maxUsage) * 100 + '%' })}
        />
        <div className="caption">
          {[0, 2500, 5000, 7500, 10000, 12500, 15000].map((n) => (
            <button
              className={n === electricity.usage ? 'selected' : ''}
              key={n}
              onClick={() => electricity.setUsage(n)}
            >
              {num(n)}
            </button>
          ))}
        </div>
      </div>
      <div className="usage-entry gas-entry">
        <label>
          <input
            type="checkbox"
            autoComplete="off"
            checked={withGas}
            onChange={(e) => setWithGas(e.target.checked)}
          />{' '}
          Include mains gas
        </label>
        {withGas ? <YearlyUse fuel="gas" /> : <small>No gas charges</small>}
      </div>
      <div className="period-picker">
        <Kicker>Compare a year at</Kicker>
        <div className="tabs" role="group" aria-label="Price cap period">
          {quarters.map((q, i) => (
            <button
              key={q.start}
              aria-pressed={v.bill.quarter === i}
              onClick={() => v.bill.setQuarter(i)}
            >
              {q.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
