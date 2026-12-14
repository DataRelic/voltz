import { useState } from 'react'
import { ArrowDown, ArrowUp, ExternalLink } from 'lucide-react'
import { annualBill, names, quarters, regions } from '../../shared/bills.ts'
import { clamp, money, num } from '../format.ts'
import { useVoltz } from '../session.tsx'
import { css, Hero, Kicker, LineItem, More, PanelHeading } from '../components/Atoms.tsx'

export function billRows(kwh: number, quarter: number) {
  return regions.map((r) => annualBill(r, kwh, quarter)).sort((a, b) => b.total - a.total)
}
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
export function BillSummary() {
  const v = useVoltz()
  const b = annualBill(v.region, v.usage, v.quarter)
  const gb = annualBill('GB', v.usage, v.quarter)
  const gap = b.total - gb.total
  const quarter = quarters[v.quarter]
  const rows = billRows(v.usage, v.quarter)
  const rank = rows.findIndex((x) => x.region === v.region)
  const color = v.region === 'GB' ? 'var(--in)' : heatColour(rank)
  return (
    <>
      <div className="main-stat" id="household-estimate" tabIndex={-1}>
        <Kicker>{b.name} rates</Kicker>
        <Hero
          label="Home electricity bill"
          value={money(b.total, 0)}
          unit="a year"
          colour={color}
          guide="bills"
          compact
        />
        <p className="reading-context">
          Estimate for <strong>one household</strong> using <strong>{num(v.usage)} kWh</strong> a year.
          Assumes {quarter.label} prices for all 12 months.
        </p>
        <div className="bill-delta">
          {v.region === 'GB' ? (
            <>{money(rows[0].total - rows.at(-1)!.total)} from lowest to highest bill</>
          ) : (
            <>
              {gap === 0 ? (
                'Same as at GB average rates'
              ) : (
                <>
                  {gap > 0 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                  {money(Math.abs(gap))} {gap > 0 ? 'more' : 'less'} than at GB rates
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className="bill-detail division">
        <PanelHeading>How it adds up</PanelHeading>
        <div className="flow-bar">
          <i style={{ width: (100 * b.energy) / b.total + '%' }} />
          <b />
        </div>
        <LineItem
          label="Electricity used"
          note={num(v.usage) + ' kWh × ' + b.unit.toFixed(2) + 'p'}
          value={money(b.energy)}
          colour="var(--in)"
        />
        <LineItem
          label="Fixed daily charge"
          note={'365 days × ' + b.standing.toFixed(2) + 'p'}
          value={money(b.fixed)}
          colour="var(--out)"
        />
        <LineItem label="Per month on average" value={money(b.total / 12)} />
      </div>
      <div className="bill-bottom">
        <p className="note">
          {v.usage === 0
            ? 'The daily charge still applies even when you use no electricity.'
            : 'Uses Ofgem’s capped Direct Debit rates. Your bill depends on your plan and how much you use.'}
        </p>
        <More onClick={() => v.open('bills')}>How do prices vary by area?</More>
        <a className="subtle-link" href={quarter.source} target="_blank" rel="noreferrer">
          Ofgem rate table
          <ExternalLink size={13} />
        </a>
      </div>
    </>
  )
}

export function BillRanking() {
  const v = useVoltz()
  const rows = billRows(v.usage, v.quarter)
  function chooseRegion(region: string) {
    v.setRegion(region)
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
            aria-pressed={v.region === 'GB'}
            onClick={() => chooseRegion('GB')}
          >
            GB average rates
          </button>
        }
      >
        Regions
      </PanelHeading>
      <div className="caption">
        <span>Same use in each area</span>
        <span>Bill per year</span>
      </div>
      {rows.map((r, i) => (
        <button
          key={r.region}
          className="bill-row"
          aria-pressed={r.region === v.region}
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
  const max = 15000
  function enter(value: string) {
    setInput(value)
    if (value.trim() !== '' && Number.isFinite(Number(value)))
      v.setUsage(clamp(Math.round(Number(value)), 0, max))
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
            value={input ?? v.usage}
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
          value={v.usage}
          aria-label="Annual electricity use in kWh"
          onChange={(e) => v.setUsage(Number(e.target.value))}
          style={css({ '--percent': (v.usage / max) * 100 + '%' })}
        />
        <div className="caption">
          {[0, 2500, 5000, 7500, 10000, 12500, 15000].map((n) => (
            <button className={n === v.usage ? 'selected' : ''} key={n} onClick={() => v.setUsage(n)}>
              {num(n)}
            </button>
          ))}
        </div>
      </div>
      <div className="period-picker">
        <Kicker>Use prices from</Kicker>
        <div className="tabs" role="group" aria-label="Price cap period">
          {quarters.map((q, i) => (
            <button key={q.start} aria-pressed={v.quarter === i} onClick={() => v.setQuarter(i)}>
              {q.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
