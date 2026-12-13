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
      <div className="main-stat">
        <Kicker>Electricity · Direct Debit</Kicker>
        <Hero label={b.name} value={money(b.total, 0)} unit="/yr" colour={color} compact />
        <p className="note">Annualised at {quarter.label} rates</p>
        <div className="bill-delta">
          {v.region === 'GB' ? (
            <>{money(rows[0].total - rows.at(-1)!.total)} between highest and lowest</>
          ) : (
            <>
              {gap === 0 ? (
                'Same as GB average'
              ) : (
                <>
                  {gap > 0 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                  {money(Math.abs(gap))} {gap > 0 ? 'above' : 'below'} GB average
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className="bill-detail division">
        <PanelHeading>Where it goes</PanelHeading>
        <div className="flow-bar">
          <i style={{ width: (100 * b.energy) / b.total + '%' }} />
          <b />
        </div>
        <LineItem
          label="Electricity"
          note={b.unit.toFixed(2) + 'p per kWh'}
          value={money(b.energy)}
          colour="var(--in)"
        />
        <LineItem
          label="Standing charge"
          note={b.standing.toFixed(2) + 'p per day'}
          value={money(b.fixed)}
          colour="var(--out)"
        />
        <LineItem label="Monthly average" value={money(b.total / 12)} />
      </div>
      <div className="bill-bottom">
        <p className="note">
          Ofgem single-rate cap benchmark. Actual tariffs and future rates can vary.
        </p>
        <More onClick={() => v.open('bills')}>Why do regions pay different rates?</More>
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
  return (
    <section className="bill-ranking">
      <PanelHeading
        action={
          <button
            className="text-button"
            aria-pressed={v.region === 'GB'}
            onClick={() => {
              v.setRegion('GB')
              v.resetMap()
            }}
          >
            GB average
          </button>
        }
      >
        Regions
      </PanelHeading>
      <div className="caption">
        <span>Distribution area</span>
        <span>Annual cost</span>
      </div>
      {rows.map((r, i) => (
        <button
          key={r.region}
          className="bill-row"
          aria-pressed={r.region === v.region}
          onClick={() => {
            v.setRegion(r.region)
            v.resetMap()
          }}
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
          Annual use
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
        <Kicker>Price cap period</Kicker>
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
