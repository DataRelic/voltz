import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { maxUsage, names, quarters, regions } from '../../shared/bills.ts'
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
    <strong>
      {whole}
      <small>.{pence}</small>
    </strong>
  )
}

export function BillSummary() {
  const { bill: b, open } = useVoltz()
  const { past, projected, shown, year, historical } = b
  const difference = past ? (Math.round(projected.total * 100) - Math.round(past.total * 100)) / 100 : 0
  const rank = b.rows.findIndex((x) => x.region === b.region)
  const color = b.region === 'GB' ? 'var(--in)' : heatColour(rank)
  return (
    <>
      <div className="main-stat" id="household-estimate" tabIndex={-1}>
        <Kicker>{shown.name} rates</Kicker>
        <section className="hero">
          <HeroHeading label="Home electricity bill" guide="bills" />
          <p className="reading-context">
            Estimate for <strong>one household</strong> using <strong>{num(b.usage)} kWh</strong> a
            year.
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
      </div>
      <div className="bill-detail division">
        <PanelHeading>
          {historical ? 'Last 12 months' : b.current ? 'A year at today’s prices' : b.period + ' rates'}
        </PanelHeading>
        <div className="flow-bar">
          <i style={{ width: (100 * shown.energy) / shown.total + '%' }} />
          <b />
        </div>
        <LineItem
          label="Electricity used"
          note={
            num(b.usage) +
            ' kWh' +
            (historical
              ? b.usage > 0
                ? ' · ' + ((shown.energy * 100) / b.usage).toFixed(2) + 'p on average'
                : ''
              : ' × ' + projected.unit.toFixed(2) + 'p')
          }
          value={money(shown.energy)}
          colour="var(--in)"
        />
        <LineItem
          label="Fixed daily charge"
          note={
            shown.days +
            ' days' +
            (historical
              ? ' · ' + ((shown.fixed * 100) / shown.days).toFixed(2) + 'p on average'
              : ' × ' + projected.standing.toFixed(2) + 'p')
          }
          value={money(shown.fixed)}
          colour="var(--out)"
        />
        <LineItem label="Per month on average" value={money(shown.total / 12)} />
      </div>
      <div className="bill-bottom">
        <p className="note">
          {b.usage === 0
            ? 'The daily charge still applies even when you use no electricity.'
            : b.actual
              ? 'Uses your kWh for each period and Ofgem’s capped Direct Debit rates.'
              : past
                ? 'We use Ofgem’s Direct Debit rates for each period and assume more use in winter.'
                : 'Ofgem’s capped Direct Debit rates. Your tariff and usage may differ.'}
        </p>
        <More onClick={() => open('bills')}>
          {past
            ? 'See past rates and ' + (b.actual ? 'edit' : 'enter') + ' your kWh'
            : 'How do prices vary by area?'}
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
        <span>Same home</span>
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

export function BillControls() {
  const v = useVoltz()
  const [input, setInput] = useState<string>()
  const max = maxUsage
  function enter(value: string) {
    setInput(value)
    if (value.trim() !== '' && Number.isFinite(Number(value)))
      v.bill.setUsage(clamp(Math.round(Number(value)), 0, max))
  }
  return (
    <section
      className="timeline bill-controls"
      aria-label="Electricity cost inputs"
      onPointerDownCapture={v.interrupt}
      onKeyDownCapture={v.interrupt}
    >
      <div className="usage-entry">
        <label htmlFor="kwh" className="kicker">
          Yearly use
        </label>
        <span>
          <input
            id="kwh"
            value={input ?? v.bill.usage}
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
          kWh
        </span>
      </div>
      <div className="slider-block">
        <input
          type="range"
          min={0}
          max={max}
          step={1}
          value={v.bill.usage}
          aria-label="Annual electricity use in kWh"
          onChange={(e) => v.bill.setUsage(Number(e.target.value))}
          style={css({ '--percent': (v.bill.usage / max) * 100 + '%' })}
        />
        <div className="caption">
          {[0, 2500, 5000, 7500, 10000, 12500, 15000].map((n) => (
            <button
              className={n === v.bill.usage ? 'selected' : ''}
              key={n}
              onClick={() => v.bill.setUsage(n)}
            >
              {num(n)}
            </button>
          ))}
        </div>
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
