import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { electricityAtMonthRates, typicalUsage } from '../../shared/bills.ts'
import { priceCaps } from '../../shared/caps.ts'
import { money, num } from '../format.ts'
import { publicData } from '../publicData.ts'
import { css } from './Atoms.tsx'
import { Outside } from './Sources.tsx'

const mix = 'https://www.neso.energy/data-portal/historic-generation-mix'
const flows = 'https://www.neso.energy/data-portal/historic-demand-data'
const limits = 'https://www.neso.energy/data-portal/constraint-breakdown'
const metrics = {
  generation: [
    'Electricity made in GB',
    'This total excludes imports and includes estimates for smaller wind and solar sites that the five-minute grid figures can miss.',
    mix,
  ],
  wind: [
    'Wind power',
    'Includes wind farms connected to both the national grid and local networks.',
    mix,
  ],
  gas: [
    'Electricity from gas',
    'Electricity made in gas-fired power stations. Gas used for heating homes is separate.',
    mix,
  ],
  solar: [
    'Solar power',
    'NESO’s solar category includes estimates for local panels. Some grid-connected solar farms are counted under other generation.',
    mix,
  ],
  demand: [
    'Grid demand',
    'Electricity Britain needed from the grid. This excludes exports, power used at generating stations and energy used to pump water into storage.',
    flows,
  ],
  imports: [
    'Electricity imported',
    'All electricity flowing into GB across its cables. Exports are counted separately, even in the same half hour.',
    flows,
  ],
  exports: [
    'Electricity exported',
    'All electricity flowing out of GB. Imports on other cables are counted separately.',
    flows,
  ],
  thermal: [
    'Cost of grid limits',
    'What NESO reported spending to manage thermal limits on power lines. These costs can overlap with wind payments. They do not measure avoidable waste.',
    limits,
  ],
  home: [
    'Home electricity · 1 year',
    'The annual cost of ' +
      num(typicalUsage.electricity) +
      ' kWh at that month’s GB average capped Direct Debit rates. Includes 365 daily charges and applicable VAT. Holding use fixed isolates the effect of prices. Your actual bill depends on your use and tariff.',
    priceCaps[0].source,
  ],
} as const
type Metric = keyof typeof metrics
type Month = Record<Exclude<Metric, 'home'>, number | null> & {
  month: string
  periods: number
  mixPeriods: number
  demandPeriods: number
  costDays: number
}
const label = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const when = (month: string) => label.format(new Date(month + '-01'))
const value = (m: Month, key: Metric) => (key === 'home' ? electricityAtMonthRates(m.month) : m[key])
const format = (n: number, key: Metric) =>
  key === 'home'
    ? money(n)
    : key === 'thermal'
      ? money(n / 1e6, 1) + 'm'
      : (n / 1e6).toFixed(2) + ' TWh'
const palette: Record<Metric, string> = {
  generation: 'var(--in)',
  wind: 'var(--sea)',
  gas: 'var(--out)',
  solar: 'var(--solar)',
  demand: 'var(--sea)',
  imports: 'var(--in)',
  exports: 'var(--out)',
  thermal: 'var(--out)',
  home: 'var(--violet)',
}

function missing(m: Month, key: Metric) {
  if (key === 'home') return 'We have no cap rates for this month.'
  if (key === 'thermal') {
    const days = new Date(Date.parse(m.month + '-01') + 32 * 86400000)
    days.setUTCDate(0)
    return (
      'NESO published costs for ' +
      m.costDays +
      ' of ' +
      days.getUTCDate() +
      ' days. The monthly total is unavailable.'
    )
  }
  const count = metrics[key][2] === mix ? m.mixPeriods : m.demandPeriods
  return (
    'The archive covers ' +
    num(count) +
    ' of ' +
    num(m.periods) +
    ' half hours. The monthly total is unavailable.'
  )
}

export function History() {
  const [rows, setRows] = useState<Month[]>()
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setError(false)
    void publicData(
      '/data/history.json',
      AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    )
      .then(async (r) => {
        if (!r.ok) throw Error()
        const data: Month[] = await r.json()
        if (!Array.isArray(data) || !data.length) throw Error()
        if (!controller.signal.aborted) setRows(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [attempt])
  if (!rows)
    return error ? (
      <button className="more" onClick={() => setAttempt((a) => a + 1)}>
        Retry loading monthly data
      </button>
    ) : (
      <p role="status">Loading monthly figures…</p>
    )
  return <Explorer rows={rows} />
}

function Explorer({ rows }: { rows: Month[] }) {
  const [metric, setMetric] = useState<Metric>('generation')
  const [selected, setSelected] = useState<string>()
  const [short, setShort] = useState(false)
  const [title, description, source] = metrics[metric]
  const bill = metric === 'home'
  const available = bill ? rows.filter((m) => m.month >= priceCaps[0].start.slice(0, 7)) : rows
  const chart = short ? available.slice(-24) : available
  const samples = chart.map((m) => value(m, metric))
  const latest = samples.findLastIndex((n) => n !== null)
  const cursor = chart.findIndex((m) => m.month === selected)
  const index = cursor < 0 ? Math.max(latest, 0) : cursor
  const month = chart[index]
  const chosen = samples[index]
  const high = Math.max(1, ...samples.map((n) => n ?? 0))
  const low = Math.min(0, ...samples.map((n) => n ?? 0))
  const span = high - low
  const height = (n: number) => (100 * (n - low)) / span
  const previous = available[available.indexOf(month) - 12]
  const lastYear = previous ? value(previous, metric) : null
  const diff = chosen !== null && lastYear !== null ? chosen - lastYear : null
  const selectIndex = (i: number) => setSelected(chart[i].month)
  const rate = priceCaps.find((q) => q.start <= month.month + '-01' && q.end >= month.month + '-01')
  return (
    <div className="history" style={css({ '--metric': palette[metric] })}>
      <div className="history-controls">
        <label>
          What to compare
          <select
            value={metric}
            onChange={(e) => {
              setMetric(e.target.value as Metric)
              setSelected(undefined)
            }}
          >
            {Object.entries(metrics).map(([k, [name]]) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Period
          <select value={short ? '24' : 'all'} onChange={(e) => setShort(e.target.value === '24')}>
            <option value="all">All months</option>
            <option value="24">Last 24 months</option>
          </select>
        </label>
      </div>
      <div className="history-stats" aria-live="polite">
        <div>
          <span>
            {when(month.month)}
            {bill ? ' rates' : ''}
          </span>
          <strong>
            {chosen === null ? 'Incomplete' : format(chosen, metric)}
            {bill && chosen !== null && <small> / year</small>}
          </strong>
        </div>
        <div>
          <span>{previous ? when(previous.month) + (bill ? ' rates' : '') : 'A year earlier'}</span>
          <b>{lastYear === null ? 'Unavailable' : format(lastYear, metric)}</b>
        </div>
        {diff !== null && (
          <div className="year-change">
            <span>Change over 1 year</span>
            <b>{!diff ? 'No change' : (diff > 0 ? '+' : '−') + format(Math.abs(diff), metric)}</b>
          </div>
        )}
      </div>
      <div className="history-chart">
        <div className="history-grid" aria-hidden="true">
          <span>{format(high, metric)}</span>
          <span>{low ? format(low, metric) : 0}</span>
        </div>
        <div className="history-plot">
          {samples.map((n, i) => (
            <div
              key={i}
              aria-hidden="true"
              className={(i === index ? 'picked ' : '') + (n === null ? 'gap' : '')}
            >
              {n !== null && (
                <i
                  style={{
                    bottom: height(Math.min(0, n)) + '%',
                    height: (Math.abs(n) * 100) / span + '%',
                  }}
                />
              )}
            </div>
          ))}
          <input
            type="range"
            min={0}
            max={chart.length - 1}
            aria-label={'Select month for ' + title}
            aria-valuetext={
              when(month.month) + ' · ' + (chosen === null ? 'Incomplete' : format(chosen, metric))
            }
            value={index}
            onChange={(e) => selectIndex(e.target.valueAsNumber)}
          />
        </div>
      </div>
      <div className="history-axis">
        <span>{when(chart[0].month)}</span>
        <span>{when(chart.at(-1)!.month)}</span>
      </div>
      <div className="history-month">
        <button aria-label="Previous month" onClick={() => selectIndex(index - 1)} disabled={!index}>
          <ChevronLeft />
        </button>
        <select
          aria-label="Selected month"
          value={month.month}
          onChange={(e) => setSelected(e.target.value)}
        >
          {chart.map((m) => (
            <option key={m.month} value={m.month}>
              {when(m.month)}
            </option>
          ))}
        </select>
        <button
          aria-label="Next month"
          onClick={() => selectIndex(index + 1)}
          disabled={index === chart.length - 1}
        >
          <ChevronRight />
        </button>
      </div>
      {chosen === null && (
        <p className="notice" role="status">
          {missing(month, metric)}
        </p>
      )}
      <p>
        {description}{' '}
        {!bill && metric !== 'thermal' && 'One terawatt-hour (TWh) is a billion household units (kWh).'}
      </p>
      <p className="history-note">
        Select a bar or choose a month to compare it with the same month a year earlier.{' '}
        {samples.includes(null) && 'Striped gaps mark incomplete months. '}The latest complete month for
        this measure is {latest >= 0 ? when(chart[latest].month) : 'unavailable'}.
      </p>
      <Outside href={bill && rate ? rate.source : source}>
        {bill
          ? 'Ofgem · Regional rates for ' + when(month.month)
          : 'NESO · ' +
            (source === mix
              ? 'Generation mix'
              : source === limits
                ? 'Constraint costs'
                : 'Demand and cable flows')}
      </Outside>
      {!bill && (
        <Outside href="https://www.neso.energy/data-portal/neso-open-licence">
          Supported by National Energy SO Open Data
        </Outside>
      )}
    </div>
  )
}
