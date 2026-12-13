import { ExternalLink } from 'lucide-react'
import { boundaries } from '../../shared/boundaries.ts'
import { costLabels } from '../../shared/neso.ts'
import { benchmarkSource, benchmarkYear, months } from '../../shared/benchmark.ts'
import { estimateDemand, estimateTrade, findAt, neighbours, netFor } from '../../shared/power.ts'
import { HOUR, MINUTE, CYCLE } from '../../shared/snapshot.ts'
import { useVoltz } from '../session.tsx'
import { atTime, euros, gbDay, gbTime, largeMoney, longDay, money, num, unitPower } from '../format.ts'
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
  const price = findAt(v.market?.price, v.time, HOUR / 2)
  const national = estimateDemand(v.market?.demand ?? [], v.market?.price ?? [])
  const estimate = estimateTrade(v.frames, v.market?.price ?? [])
  const span =
    v.market?.price
      .filter((p) => Date.parse(p.time) > v.current - 24 * HOUR && Date.parse(p.time) <= v.current)
      .map((p) => p.value) ?? []
  return (
    <>
      <div className="main-stat">
        <Kicker>GB wholesale</Kicker>
        <Hero
          label="Market index"
          value={price ? money(price.value) : '—'}
          unit="/MWh"
          colour="var(--violet)"
          compact
        >
          <div className="tick-change">
            {price ? 'APX · ' + atTime(price.time) : 'No APX index for this period'}
          </div>
        </Hero>
        {span.length > 0 && (
          <div className="price-range">
            <div>
              <small>24h low</small>
              <b>{money(Math.min(...span))}</b>
            </div>
            <div>
              <small>24h high</small>
              <b>{money(Math.max(...span))}</b>
            </div>
          </div>
        )}
      </div>
      <div className="division valuation">
        <PanelHeading>Wholesale value</PanelHeading>
        <p className="note">Estimates · rolling 24 hours</p>
        <LineItem
          label="GB demand"
          note={
            national
              ? 'To ' + gbTime(national.end) + ' · ' + national.matched + '/48 periods'
              : undefined
          }
          value={national?.matched ? largeMoney(national.cost) : '—'}
        />
        <div className="caption trade-period">
          <span>Cross-border flows</span>
          <span>To {gbTime(v.current + CYCLE)}</span>
        </div>
        <LineItem
          label="Imports"
          value={estimate.matched ? largeMoney(estimate.imports) : '—'}
          colour="var(--in)"
        />
        <LineItem
          label="Exports"
          value={estimate.matched ? largeMoney(estimate.exports) : '—'}
          colour="var(--out)"
        />
        <LineItem
          label="Net imports"
          value={estimate.matched ? largeMoney(estimate.imports - estimate.exports) : '—'}
        />
        <p className="note">At GB index prices. Values overlap.</p>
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
      <PanelHeading>European markets</PanelHeading>
      <p className="note">Day-ahead · €/MWh · {gbTime(v.time)} UK</p>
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
                    {unitPower(net)}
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
        Different currencies and market periods apply. Arrows show measured power at the GB end.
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
          label="Balancing cost"
          value={money(month.actual, 0)}
          unit="million"
          colour="var(--paper)"
          compact
        />
        <p className="note">GB monthly outturn · NESO</p>
        <div className="benchmark-delta" style={{ color: flowColour(-delta) }}>
          {money(Math.abs(delta), 0)}m {delta > 0 ? 'above' : 'below'} benchmark
        </div>
        <LineItem label="Benchmark" value={money(month.benchmark, 0) + 'm'} />
        <LineItem
          label="Difference"
          value={(delta > 0 ? '+' : '') + ((100 * delta) / month.benchmark).toFixed(1) + '%'}
        />
      </div>
      <div className="division">
        <p className="note">
          Balancing keeps supply and demand matched within grid limits. Outages and limited transfer
          capacity can push costs above the benchmark.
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
        <h2>Balancing costs against benchmark</h2>
        <div className="legend">
          <span>
            <i />
            Above
          </span>
          <span>
            <i />
            Below
          </span>
          <span>
            <i />
            Benchmark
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
                m.name + ' ' + benchmarkYear + ', £' + m.actual + 'm, benchmark £' + m.benchmark + 'm'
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
              <span className="sr">, £ million, benchmark £{m.benchmark} million</span>
            </button>
          ))}
        </div>
      </div>
      <div className="monthly-hint">Select a month to inspect the difference · £ million</div>
    </div>
  )
}

export function DailyCosts() {
  const v = useVoltz()
  const days = v.feeds.balancing?.data
  const day = days?.find((d) => d.date === v.costDate) ?? days?.at(-1)

  return (
    <section className="daily">
      <PanelHeading>Daily breakdown</PanelHeading>
      {day ? (
        <>
          <p className="note">{longDay(day.date)}</p>
          <div className="detail-measure" title={money(day.costGbp)}>
            {largeMoney(day.costGbp)}
          </div>
          <p className="note">
            Six published cost categories. The monthly report includes further adjustments.
          </p>
          <div className="division">
            <Kicker>Cost categories</Kicker>
            {costLabels.map((label, i) => (
              <LineItem
                key={label}
                label={label}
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
              Show network constraints
            </More>
          </div>
          <More onClick={() => v.open('balances')}>How the figures fit together</More>
        </>
      ) : (
        <p className="note">Waiting for complete settlement days.</p>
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
          <Kicker>{network ? 'GB constraints' : 'Daily subtotal'}</Kicker>
          <b>{days.length} complete days</b>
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
        <Kicker>Network constraints</Kicker>
        <p className="note">Waiting for the national breakdown.</p>
      </section>
    )
  return (
    <>
      <div className="main-stat">
        <Kicker>GB · {longDay(day.date)}</Kicker>
        <Hero
          label="Constraint costs"
          value={largeMoney(day.costGbp)}
          unit=""
          compact
          colour="var(--out)"
        />
        <p className="note">
          Spending to keep electricity within the limits of the transmission network.
        </p>
      </div>
      <div className="division network-breakdown">
        <PanelHeading>Why it was spent</PanelHeading>
        <LineItem label="Thermal limits" value={largeMoney(day.thermal)} />
        <LineItem label="Voltage control" value={largeMoney(day.voltage)} />
        <LineItem label="System inertia" value={largeMoney(day.inertia)} />
        <LineItem label="Limiting largest loss" value={largeMoney(day.largestLoss)} />
        <p className="note">
          These categories overlap with balancing costs. NESO publishes them separately and can revise
          each series.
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
        <p className="note">Cost to manage this thermal boundary.</p>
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
        <More onClick={() => v.setBoundary(undefined)}>All six boundaries</More>
      </section>
    )
  }
  return (
    <section className="boundary-list">
      <PanelHeading>Thermal boundaries</PanelHeading>
      <p className="note">Daily costs · {day ? gbDay(day.date) : 'Unavailable'}</p>
      <div className="boundary-rows">
        {data.map((b) => (
          <button key={b.id} onClick={() => v.setBoundary(b.id)}>
            <LineItem
              label={b.label}
              note={b.id}
              value={b.amount === undefined ? '—' : largeMoney(b.amount)}
              colour={b.amount ? 'var(--out)' : undefined}
            />
          </button>
        ))}
      </div>
      <p className="note">
        NESO reports these six boundaries separately. They cover only part of the total cost of managing
        the flow of power.
      </p>
    </section>
  )
}
