import { ChevronRight, ExternalLink } from 'lucide-react'
import { boundaries } from '../../shared/boundaries.ts'
import { costLabels } from '../../shared/neso.ts'
import { benchmarkSource, benchmarkYear, months } from '../../shared/benchmark.ts'
import { estimateDemand, estimateTrade, findAt, neighbours, netFor } from '../../shared/power.ts'
import { HOUR, MINUTE, CYCLE } from '../../shared/snapshot.ts'
import { useVoltz } from '../session.tsx'
import {
  euros,
  gbDay,
  gbTime,
  largeMoney,
  longDay,
  money,
  num,
  timeWindow,
  unitPence,
  unitPower,
} from '../format.ts'
import {
  css,
  FlowIcon,
  flowColour,
  Hero,
  Kicker,
  LineItem,
  More,
  PanelHeading,
  Tabs,
  Trace,
} from '../components/Atoms.tsx'
import { LinkDetail, SEM } from './Flows.tsx'

export function CostSummary() {
  const v = useVoltz()
  return (
    <>
      <Tabs
        label="Cost view"
        items={['Markets', 'Balancing', 'Network'] as const}
        selected={v.costView}
        change={(c) => {
          v.setCostView(c)
          v.setBoundary(undefined)
          v.setNeighbour(undefined)
          v.now()
          v.resetMap()
        }}
      />
      {v.costView === 'Markets' ? (
        <MarketSummary />
      ) : v.costView === 'Network' ? (
        <NetworkSummary />
      ) : (
        <BalanceSummary />
      )}
    </>
  )
}

function MarketSummary() {
  const v = useVoltz()
  const price = v.price
  const { retail } = v.bill
  const pending = price && Date.parse(price.time) + HOUR / 2 <= v.time
  const national = estimateDemand(v.market?.demand ?? [], v.market?.price ?? [])
  const estimate = estimateTrade(v.frames, v.market?.price ?? [])
  const span =
    v.market?.price
      .filter((p) => Date.parse(p.time) > v.current - 24 * HOUR && Date.parse(p.time) <= v.current)
      .map((p) => p.value) ?? []
  return (
    <>
      <div className="main-stat">
        <Kicker>
          {price
            ? timeWindow(Date.parse(price.time), Date.parse(price.time) + HOUR / 2)
            : 'GB · half-hour price'}
        </Kicker>
        <Hero
          label="GB wholesale price"
          guide="trade"
          value={price ? unitPence(price.value) : '—'}
          unit="per kWh"
          colour="var(--violet)"
          compact
        >
          <div className="reading-context">
            {price ? (
              <>
                {pending ? 'Last published price' : 'Trading price'} ·{' '}
                <strong>{money(price.value)}</strong> per 1,000 kWh.
              </>
            ) : (
              'No trading price for this half hour.'
            )}
          </div>
        </Hero>
        {span.length > 0 && (
          <div className="price-range">
            <div>
              <small>24h low</small>
              <b>{unitPence(Math.min(...span))}</b>
            </div>
            <div>
              <small>24h high</small>
              <b>{unitPence(Math.max(...span))}</b>
            </div>
          </div>
        )}
        {retail && (
          <button
            className="household-rate"
            onClick={() => {
              v.bill.showElectricityToday()
              v.select('Bills')
            }}
          >
            <span>
              Home electricity <b>{money(retail.total / 12)}/mo</b>
              <ChevronRight size={14} aria-hidden="true" />
            </span>
            <small>
              {retail.unit.toFixed(2)}p/kWh + {retail.standing.toFixed(2)}p a day
            </small>
            <small>
              {retail.name} · {num(retail.kwh)} kWh/yr · today
            </small>
          </button>
        )}
      </div>
      <div className="division valuation">
        <PanelHeading>24-hour estimates</PanelHeading>
        <p className="note">At GB wholesale prices</p>
        <LineItem
          label="Power used from GB grid"
          note={
            national
              ? '24 hours to ' +
                gbTime(national.end) +
                (national.matched < 48 ? ' · ' + national.matched + '/48 half hours' : '')
              : undefined
          }
          value={national?.matched ? largeMoney(national.cost) : '—'}
        />
        <div className="caption trade-period">
          <span>
            {estimate.matched < 288 ? estimate.matched + ' of 288 readings' : 'Across GB borders'}
          </span>
          <span>To {gbTime(v.current + CYCLE)}</span>
        </div>
        <LineItem
          label="Imports into GB"
          value={estimate.matched ? largeMoney(estimate.imports) : '—'}
          colour="var(--in)"
        />
        <LineItem
          label="Exports from GB"
          value={estimate.matched ? largeMoney(estimate.exports) : '—'}
          colour="var(--out)"
        />
        <LineItem
          label="Imports minus exports"
          value={estimate.matched ? largeMoney(estimate.imports - estimate.exports) : '—'}
        />
        <More onClick={() => v.open('trade')}>How this is calculated</More>
      </div>
    </>
  )
}

export function MarketRight() {
  const v = useVoltz()
  const chosen = neighbours.find((n) => n.slug === v.neighbour)
  if (chosen) return <LinkDetail country={chosen} />
  return (
    <section className="market-list">
      <PanelHeading>European prices</PanelHeading>
      <p className="note">
        Prices agreed the day before for {gbTime(v.time)} UK time. Euros per 1,000 kWh (1 MWh).
      </p>
      <div className="market-rows">
        {neighbours
          .filter((c) => c.zone)
          .map((c) => {
            const zone = v.feeds[c.zone!]?.data
            const point = zone && findAt(zone.prices, v.time, zone.interval * MINUTE)
            const net = netFor(v.frame, c)
            return (
              <button key={c.slug} className="market-row" onClick={() => v.showLink(c.slug)}>
                <div>
                  <span>{c.zoneName}</span>
                  <strong>{point ? euros(point.value) : '—'}</strong>
                </div>
                <div>
                  <span style={{ color: flowColour(net) }}>
                    <FlowIcon value={net} size={13} />
                    {unitPower(net)} {net > 0 ? 'into GB' : net < 0 ? 'out of GB' : ''}
                  </span>
                  <small>
                    {c.zone}
                    {point ? ' · ' + gbTime(point.time) : ''}
                  </small>
                </div>
              </button>
            )
          })}
      </div>
      <a className="more" target="_blank" rel="noreferrer" href={SEM}>
        Irish market results
        <ExternalLink size={14} />
      </a>
      <p className="note">
        Arrows show power crossing the cables. The prices above apply to each local market.
      </p>
      <More
        onClick={() => {
          v.now()
          v.setCostView('Balancing')
        }}
      >
        See GB balancing costs
      </More>
    </section>
  )
}

function BalanceSummary() {
  const v = useVoltz()
  const month = months[v.month ?? months.length - 1]
  const delta = month.actual - month.benchmark
  return (
    <>
      <div className="main-stat">
        <Kicker>
          {month.name} {benchmarkYear}
        </Kicker>
        <Hero
          label="Balancing the grid"
          guide="balances"
          value={money(month.actual, 0)}
          unit="million"
          colour="var(--paper)"
          compact
        />
        <p className="reading-context">
          What Britain’s grid operator spent that month to match supply to demand and keep the grid
          stable.
        </p>
        <div className="benchmark-delta" style={{ color: flowColour(-delta) }}>
          {money(Math.abs(delta), 0)}m {delta > 0 ? 'more' : 'less'} than estimated
        </div>
        <LineItem label="Estimated cost" value={money(month.benchmark, 0) + 'm'} />
        <LineItem
          label="Difference"
          value={(delta > 0 ? '+' : '') + ((100 * delta) / month.benchmark).toFixed(1) + '%'}
        />
      </div>
      <div className="division">
        <p className="note">
          The grid operator, NESO, estimates a typical cost using wind power and wholesale prices.
          Faults or busy power lines can push the actual cost higher.
        </p>
        <a className="more" target="_blank" rel="noreferrer" href={benchmarkSource}>
          Read the October report
          <ExternalLink size={14} />
        </a>
      </div>
    </>
  )
}

export function MonthlyChart() {
  const v = useVoltz()
  const idx = v.month ?? months.length - 1
  const max = 800
  return (
    <div className="monthly">
      <div className="monthly-top">
        <Kicker>GB · April – October 2026</Kicker>
        <h2>What it cost to balance the grid</h2>
        <div className="legend">
          <span>
            <i />
            Over estimate
          </span>
          <span>
            <i />
            Under estimate
          </span>
          <span>
            <i />
            Estimate
          </span>
        </div>
      </div>
      <div className="monthly-plot">
        {[0, 200, 400, 600, 800].map((y) => (
          <div key={y} className="ruler" style={{ bottom: (100 * y) / max + '%' }}>
            <span>{y ? '£' + y + 'm' : '£0'}</span>
          </div>
        ))}
        <div className="month-bars">
          {months.map((m, i) => (
            <button
              type="button"
              className="month"
              title={
                m.name +
                ' ' +
                benchmarkYear +
                ', £' +
                m.actual +
                'm spent, £' +
                m.benchmark +
                'm estimated'
              }
              aria-pressed={i === idx}
              onClick={() => v.setMonth(i)}
              key={m.name}
              style={css({
                '--actual': (m.actual / max) * 100 + '%',
                '--line': (m.benchmark / max) * 100 + '%',
                '--shade': m.actual > m.benchmark ? 'var(--out)' : 'var(--in)',
              })}
            >
              <div className="bar" />
              <span className="actual-value">{m.actual}</span>
              <i />
              <span className="month-name">{m.name.slice(0, 3)}</span>
              <span className="sr">, £ million spent, estimated cost £{m.benchmark} million</span>
            </button>
          ))}
        </div>
      </div>
      <div className="monthly-hint">Select a month to compare costs · £ million</div>
    </div>
  )
}

const serviceNames: Record<(typeof costLabels)[number], string> = {
  'Energy imbalance': 'Matching supply to use',
  'Frequency control': 'Steady grid frequency',
  'Positive reserve': 'Standby to raise supply',
  Constraints: 'Managing grid limits',
  'Negative reserve': 'Standby to cut supply',
  Other: 'Other services',
}
export function DailyCosts() {
  const v = useVoltz()
  const day = v.balance

  return (
    <section className="daily">
      <PanelHeading>Daily balancing costs</PanelHeading>
      {day ? (
        <>
          <p className="note">{longDay(day.date)}</p>
          <div className="detail-measure" title={money(day.costGbp)}>
            {money(day.costGbp, 0)}
          </div>
          <p className="note">
            Six services for this day. Negative amounts reduce the total. The monthly report includes
            other adjustments.
          </p>
          <div className="division">
            <Kicker>What the grid needed</Kicker>
            {costLabels.map((label, i) => (
              <LineItem
                key={label}
                label={serviceNames[label]}
                value={day.components?.[i] !== undefined ? largeMoney(day.components[i]) : '—'}
                colour={day.components?.[i] < 0 ? 'var(--in)' : undefined}
              />
            ))}
            <More
              onClick={() => {
                v.setCostView('Network')
                v.resetMap()
              }}
            >
              See costs of grid limits
            </More>
          </div>
          <More onClick={() => v.open('balances')}>How the figures fit together</More>
        </>
      ) : (
        <p className="note">Waiting for a full day of costs.</p>
      )}
    </section>
  )
}

export function DailyTimeline() {
  const v = useVoltz()
  const network = v.costView === 'Network'
  const days = (network ? v.feeds.network?.data : v.feeds.balancing?.data) ?? []
  const lastDay = days.at(-1)
  if (!lastDay)
    return (
      <section className="timeline">
        <p className="note">No daily cost figures available yet.</p>
      </section>
    )
  const selected = days.find((d) => d.date === v.costDate) ?? lastDay
  const max = Math.max(...days.map((d) => Math.abs(d.costGbp)), 1)
  const period = Array.from({ length: 30 }, (_, i) =>
    new Date(Date.parse(lastDay.date) - (29 - i) * 24 * HOUR).toISOString().slice(0, 10),
  )
  return (
    <section className="timeline daily-strip" aria-label="Reported days">
      <div className="time-lead">
        <div>
          <Kicker>{network ? 'Grid limits' : 'Balancing costs'}</Kicker>
          <b>Choose a day</b>
        </div>
      </div>
      <div className="daily-bars">
        {period.map((date, i) => {
          const d = days.find((x) => x.date === date)
          const label = longDay(date) + (d ? ', ' + money(d.costGbp) : ', incomplete data')
          return (
            <button
              title={label}
              key={date}
              aria-label={label}
              disabled={!d}
              onClick={() => {
                v.interrupt()
                v.setCostDate(date)
              }}
              aria-pressed={selected.date === date}
            >
              {d ? (
                <i
                  style={{
                    height: Math.max(1, (Math.abs(d.costGbp) * 100) / max) + '%',
                    background: d.costGbp < 0 ? 'var(--in)' : undefined,
                  }}
                />
              ) : (
                <em>–</em>
              )}
              {(i % 5 === 0 || i === 29) && (
                <small>
                  {num(new Date(date).getUTCDate())}{' '}
                  {new Date(date).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}
                </small>
              )}
            </button>
          )
        })}
      </div>
      <button
        className="time-reset"
        disabled={selected === lastDay}
        onClick={() => {
          v.interrupt()
          v.setCostDate(undefined)
        }}
      >
        Latest day
      </button>
    </section>
  )
}
function NetworkSummary() {
  const v = useVoltz()
  const day = v.network
  if (!day)
    return (
      <section className="main-stat">
        <Kicker>Cost of grid limits</Kicker>
        <p className="note">Waiting for the national breakdown.</p>
      </section>
    )
  return (
    <>
      <div className="main-stat">
        <Kicker>GB · {longDay(day.date)}</Kicker>
        <Hero
          label="Cost of grid limits"
          guide="balances"
          value={Math.abs(day.costGbp) >= 1e6 ? money(day.costGbp / 1e6) : money(day.costGbp, 0)}
          unit={Math.abs(day.costGbp) >= 1e6 ? 'million' : ''}
          compact
          colour="var(--out)"
        />
        <p className="reading-context">
          What the grid operator spent that day to prevent overloads and keep Britain’s grid stable.
        </p>
      </div>
      <div className="division network-breakdown">
        <PanelHeading>What it paid for</PanelHeading>
        <LineItem label="Preventing line overloads" value={largeMoney(day.thermal)} />
        <LineItem label="Keeping voltage steady" value={largeMoney(day.voltage)} />
        <LineItem label="Slowing frequency changes" value={largeMoney(day.inertia)} />
        <LineItem label="Limiting sudden power loss" value={largeMoney(day.largestLoss)} />
        <p className="note">
          Balancing costs already include some of this spending. Adding both totals would count it
          twice.
        </p>
        <More onClick={() => v.open('balances')}>What these measures mean</More>
      </div>
    </>
  )
}

export function NetworkDetails() {
  const v = useVoltz(),
    day = v.network
  const costs = v.feeds.constraints?.data ?? []
  const data = boundaries.map((b) => ({
    ...b,
    amount: costs.find((d) => d.date === day?.date && d.boundary === b.id)?.costGbp,
  }))
  const choice = data.find((d) => d.id === v.boundary)
  if (choice) {
    const history = costs.filter((d) => d.boundary === choice.id)
    const high = history.toSorted((a, b) => b.costGbp - a.costGbp)[0]
    const rows = history.map((r) => r.costGbp)
    return (
      <section className="boundary-detail">
        <PanelHeading back={() => v.setBoundary(undefined)}>{choice.label}</PanelHeading>
        <p className="note">
          {choice.id} · {day ? longDay(day.date) : 'No date'}
        </p>
        <div className="detail-measure" style={{ color: 'var(--out)' }}>
          {choice.amount === undefined ? '—' : largeMoney(choice.amount)}
        </div>
        <p className="note">Cost of keeping power lines within their limits here.</p>
        {high && (
          <div className="division">
            <Kicker>Recent daily costs</Kicker>
            <Trace values={rows} color="var(--out)" />
            <div className="caption">
              <span>{gbDay(history[0].date)}</span>
              <span>{gbDay(history.at(-1)!.date)}</span>
            </div>
            <LineItem label="Highest day" note={longDay(high.date)} value={largeMoney(high.costGbp)} />
            <LineItem
              label={history.length + ' reported days'}
              value={largeMoney(rows.reduce((a, b) => a + b, 0))}
            />
            {v.feeds.network?.data.find((d) => d.date === high.date) && (
              <More onClick={() => v.setCostDate(high.date)}>Go to highest day</More>
            )}
          </div>
        )}
        <More onClick={() => v.setBoundary(undefined)}>All six areas</More>
      </section>
    )
  }
  return (
    <section className="boundary-list">
      <PanelHeading>Power line limits</PanelHeading>
      <p className="note">Cost to avoid overloads · {day ? gbDay(day.date) : 'Unavailable'}</p>
      <div className="boundary-rows">
        {data.map((b) => (
          <button key={b.id} onClick={() => v.setBoundary(b.id)}>
            <LineItem
              label={b.label}
              value={b.amount === undefined ? '—' : largeMoney(b.amount)}
              colour={b.amount ? 'var(--out)' : undefined}
            />
          </button>
        ))}
      </div>
      <p className="note">
        The map shows six places where power lines can get too busy. These costs cover only part of
        Britain’s grid.
      </p>
    </section>
  )
}
