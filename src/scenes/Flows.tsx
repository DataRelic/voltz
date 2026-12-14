import { Activity, ChartNoAxesCombined, CircleGauge, ExternalLink, PlugZap } from 'lucide-react'
import { useVoltz } from '../session.tsx'
import { euros, gbTime, gw, unitPence, num, unitPower } from '../format.ts'
import {
  exchange,
  findAt,
  lastChange,
  linkTotals,
  neighbours,
  netFor,
  type Neighbour,
} from '../../shared/power.ts'
import { HOUR, MINUTE, CYCLE } from '../../shared/snapshot.ts'
import {
  FlowIcon,
  flowColour,
  flowDirection,
  Hero,
  Kicker,
  LineItem,
  More,
  PanelHeading,
  Reading,
  Trace,
} from '../components/Atoms.tsx'
import { FuelMix } from '../components/Fuels.tsx'
import type { TimedValue } from '../../shared/grid.ts'

export function FlowSummary() {
  const v = useVoltz()
  const { incoming, outgoing, net } = exchange(v.frame)
  const diff = lastChange(v.history)?.difference
  const reversed = diff !== undefined && net * (net - diff) < 0
  const portion = incoming + outgoing === 0 ? 0 : (100 * incoming) / (incoming + outgoing)
  const direction = net > 0 ? 'Britain imported' : net < 0 ? 'Britain exported' : 'Equal in and out'
  const motion = diff === undefined || diff === 0 ? 0 : diff * Math.sign(net)
  const until = v.live ? v.clock : v.time
  const recent = (series: TimedValue[] | undefined, window = 24 * HOUR) =>
    series?.filter((p) => {
      const t = Date.parse(p.time)
      return t <= until && t >= until - window
    }) ?? []
  const demand = recent(v.market?.demand),
    price = recent(v.market?.price),
    freq = recent(v.market?.frequency, 12 * MINUTE)
  const demandValue = findAt(demand, until, v.live ? 2 * HOUR : HOUR / 2),
    priceValue = findAt(price, until, v.live ? 2 * HOUR : HOUR / 2),
    frequency = findAt(freq, until, 5 * MINUTE)
  return (
    <>
      <div className="main-stat">
        <Kicker>5 min average</Kicker>
        <Hero
          label={direction}
          value={Math.abs(net) < 100 ? num(Math.abs(net)) : gw(net)}
          unit={Math.abs(net) < 100 ? 'MW' : 'GW'}
          colour={flowColour(net)}
          guide="power"
        >
          <p className="flow-comparison">
            {net > 0
              ? 'more than it exported'
              : net < 0
                ? 'more than it imported'
                : 'difference across all cables'}
          </p>
          <div className="tick-change">
            {reversed ? (
              'Direction reversed in 5 min'
            ) : diff !== undefined && net !== 0 ? (
              <>
                <strong>
                  {motion > 0 ? '↑ ' : motion < 0 ? '↓ ' : ''}
                  {num(Math.abs(diff))} MW
                </strong>{' '}
                in 5 min
              </>
            ) : (
              <>5 min average · {gbTime(v.time)}</>
            )}
          </div>
        </Hero>
        <div className="flow-totals">
          {[
            [incoming, 1],
            [outgoing, -1],
          ].map(([value, dir]) => (
            <div key={dir} style={{ color: flowColour(dir) }}>
              <span>
                <FlowIcon value={dir} />
                {flowDirection(dir)}
              </span>
              <b>
                {value < 500 ? num(value) : gw(value)} <small>{value < 500 ? 'MW' : 'GW'}</small>
              </b>
            </div>
          ))}
        </div>
        <div className="flow-bar">
          <i style={{ width: portion + '%' }} />
          {outgoing > 0 && <b />}
        </div>
        <More onClick={() => v.open('cables')}>See all 10 power cables</More>
      </div>
      <section className="readings">
        <PanelHeading>Britain’s grid</PanelHeading>
        <Reading
          label="GB demand"
          icon={PlugZap}
          series={demandValue ? demand : []}
          value={demandValue ? gw(demandValue.value) : '—'}
          unit="GW"
          colour="#88baff"
          onClick={() => v.select('Demand')}
          info="National demand, forecasts and regional differences"
        />
        <Reading
          label="Trade price"
          icon={ChartNoAxesCombined}
          series={priceValue ? price : []}
          value={priceValue ? unitPence(priceValue.value) : '—'}
          unit="/kWh"
          colour="#c4a4ff"
          onClick={() => v.select('Costs')}
          info="Short-term electricity trading price before delivery and supplier costs"
        />
        <Reading
          label="Frequency"
          icon={Activity}
          series={frequency ? freq : []}
          value={frequency ? frequency.value.toFixed(3) : '—'}
          unit="Hz"
          colour="#61e2d6"
          info="The grid aims for 50 cycles per second (50 Hz). Readings arrive every 15 seconds."
        />
      </section>
    </>
  )
}

export const SEM = 'https://www.semopx.com/market-data/market-results'
export function LinkDetail({ country: n }: { country: Neighbour }) {
  const v = useVoltz(),
    mw = netFor(v.frame, n)
  const total = linkTotals(v.frames, n),
    series = n.zone ? v.feeds[n.zone]?.data : undefined
  const dayAhead = series && findAt(series.prices, v.time, series.interval * MINUTE)
  return (
    <section className="link-detail">
      <PanelHeading back={() => v.setNeighbour(undefined)}>{n.name}</PanelHeading>
      <div className="detail-measure" style={{ color: flowColour(mw) }}>
        <FlowIcon value={mw} size={23} />
        {num(Math.abs(mw))}
        <small>MW</small>
      </div>
      <p className="note">
        {mw === 0 ? 'No overall flow' : mw > 0 ? 'Into Great Britain' : 'Out of Great Britain'} ·{' '}
        {gbTime(v.time)}
      </p>
      <div className="connection-list">
        {n.cables.map((c) => {
          const flow = v.frame.links[c.id]
          return (
            <div key={c.id} className="connection">
              <LineItem
                label={c.name}
                note={flowDirection(flow)}
                value={
                  <>
                    <FlowIcon value={flow} size={14} /> {num(Math.abs(flow))} MW
                  </>
                }
                colour={flowColour(flow)}
              />
              <div className="capacity">
                <i
                  style={{
                    width: Math.min(100, Math.abs((flow / c.capacity) * 100)) + '%',
                    background: flowColour(flow),
                  }}
                />
              </div>
              <div className="caption">
                <span>{c.ports}</span>
                <span>Max {unitPower(c.capacity)}</span>
              </div>
            </div>
          )
        })}
      </div>
      <div className="division">
        <Kicker>Last 24 hours · to {gbTime(v.current + CYCLE)}</Kicker>
        <Trace color="var(--sea)" values={v.frames.map((f) => netFor(f, n))} />
        <LineItem label="Into GB" value={gw(total.imported) + ' GWh'} />
        <LineItem label="Out of GB" value={gw(total.exported) + ' GWh'} />
        {v.frames.length !== 288 && (
          <p className="note">{v.frames.length} of 288 intervals available.</p>
        )}
      </div>
      {n.zone ? (
        <LineItem
          label="Price set a day ahead"
          note={n.zoneName + (dayAhead ? ' · ' + gbTime(dayAhead.time) : '')}
          value={dayAhead ? euros(dayAhead.value) + '/MWh' : '—'}
        />
      ) : (
        <a className="more" target="_blank" rel="noreferrer" href={SEM}>
          Irish market results <ExternalLink size={14} />
        </a>
      )}
      <More onClick={() => v.open('cables')}>Compare all cables</More>
    </section>
  )
}

export function FlowRight() {
  const v = useVoltz()
  const chosen = neighbours.find((n) => n.slug === v.neighbour)
  return chosen ? (
    <LinkDetail country={chosen} />
  ) : (
    <>
      <FuelMix />
      {v.regional?.nations.GB && (
        <button
          className="carbon"
          onClick={() => v.open('regions')}
          title="Compare emissions per unit of electricity across Britain"
        >
          <CircleGauge size={17} />
          CO₂ per unit{' '}
          <strong>
            {v.regional.nations.GB.intensity} <small>gCO₂/kWh</small>
          </strong>
        </button>
      )}
    </>
  )
}
