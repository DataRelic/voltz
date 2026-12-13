import { useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Wind,
  Zap,
} from 'lucide-react'
import { billBreakdown, bottleneckCost, latestWindHour, references } from '../../shared/evidence.ts'
import { names, quarters, regions } from '../../shared/bills.ts'
import { topics, useVoltz, type Topic } from '../session.tsx'
import { atTime, gbDay, longDay, money, num, timeWindow, unitPower, zone } from '../format.ts'
import { css, Kicker, More, Tabs } from './Atoms.tsx'
import { Outside } from './Sources.tsx'
import { BidAmounts } from './BidAmounts.tsx'

const chapters = {
  Imports: ImportChapter,
  'Grid limits': GridChapter,
  'Your bill': BillChapter,
  Decisions: DecisionChapter,
}
export function Explanation() {
  const v = useVoltz()
  const Content = chapters[v.topic]
  return (
    <div className="why-content">
      <Tabs label="Explore electricity costs" items={topics} selected={v.topic} change={v.explain} />
      <div key={v.topic} className="chapter">
        <Content />
      </div>
    </div>
  )
}

function Continue({ to, children }: { to: Topic; children: string }) {
  const v = useVoltz()
  return (
    <button className="continue" onClick={() => v.explain(to)}>
      {children}
      <ArrowRight size={17} />
    </button>
  )
}

function ImportChapter() {
  const v = useVoltz()
  const h = v.hour
  const day = v.feeds.network?.data.at(-1)
  const gap = h ? h.imported - h.exported : 0
  const span = h ? Math.max(h.imported, h.exported, 1) : 1
  return (
    <>
      <h3>Why import when we have our own power?</h3>
      <p>
        Imports can be cheaper than running another gas plant. Even when turbines in Scotland have power
        to spare, the lines south can be full. A cable from France can still supply Kent.
      </p>
      {h ? (
        <div className="why-block">
          <Kicker>
            {v.savedHour ? 'Saved hour' : 'Latest priced hour'} · {timeWindow(h.start, h.end)}
          </Kicker>
          <div className="trade-meter">
            <div>
              <span>
                <ArrowDownLeft size={17} />
                Into GB
              </span>
              <strong>{money(h.imports, 0)}</strong>
              <small>{num(h.imported)} MWh</small>
              <div className="power-meter">
                <i style={{ width: (100 * h.imported) / span + '%' }} />
              </div>
            </div>
            <div>
              <span>
                <ArrowUpRight size={17} />
                Out of GB
              </span>
              <strong>{money(h.exports, 0)}</strong>
              <small>{num(h.exported)} MWh</small>
              <div className="power-meter">
                <i style={{ width: (100 * h.exported) / span + '%' }} />
              </div>
            </div>
          </div>
          <p className="why-verdict">
            {Math.abs(gap) < 0.0001 ? (
              'Imports and exports balanced over this hour.'
            ) : (
              <>
                GB {gap > 0 ? 'imported' : 'exported'}{' '}
                <b>{Math.abs(gap) < 1 ? 'under 1' : num(Math.abs(gap))} MWh</b> more than it{' '}
                {gap > 0 ? 'exported' : 'imported'}.
              </>
            )}
          </p>
          <p>
            These are estimates at the GB wholesale index. Different cables can carry power in opposite
            directions at once. The readings don’t tell us what traders paid or how much the government
            spent.
          </p>
          {h.imports < 0 || h.exports < 0 ? (
            <p>
              Negative index prices give some flows a negative value. The sign of a price does not
              change the direction of power.
            </p>
          ) : null}
          <details>
            <summary>Check the calculation by cable</summary>
            <p>
              For each of 12 five-minute readings, we divide MW by 12 to get MWh and multiply by the
              matching APX index in £/MWh. We total each direction separately before rounding. The
              banner always follows the latest complete priced hour, even during replay.
            </p>
            <table className="money-table">
              <caption>Estimated value at the GB index</caption>
              <thead>
                <tr>
                  <th>Cable</th>
                  <th>Into GB</th>
                  <th>Out of GB</th>
                </tr>
              </thead>
              <tbody>
                {h.links.map((row) => (
                  <tr key={row.name}>
                    <th scope="row">{row.name}</th>
                    <td>{row.imported ? money(row.imports, 0) : '—'}</td>
                    <td>{row.exported ? money(row.exports, 0) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Outside href={references.flows}>Elexon · Generation and interconnectors</Outside>
            <Outside href={references.index}>Elexon · GB market index</Outside>
          </details>
        </div>
      ) : (
        <p className="notice">
          Waiting for 12 consecutive five-minute readings with matching prices. Partial hours stay
          blank.
        </p>
      )}
      <h4>How much was wasted?</h4>
      <p>
        Imports alone can’t tell us. We’d need to know if a cheaper source could have reached the same
        customers at the same time.{' '}
        {day ? (
          <>
            NESO does report what Britain paid to manage grid bottlenecks. That averaged{' '}
            <b>{money(bottleneckCost(day).rate, 0)} an hour</b> on {gbDay(day.date)}.
          </>
        ) : (
          'NESO separately reports what Britain pays to manage grid bottlenecks.'
        )}
      </p>
      <Continue to="Grid limits">What did we pay to turn wind down?</Continue>
      <div className="why-links">
        <Outside href={references.trade}>Government interconnector report</Outside>
        <Outside href={references.controls}>NESO · Network limits</Outside>
      </div>
    </>
  )
}

function GridChapter() {
  const v = useVoltz()
  const hour = latestWindHour(v.feeds.windBids?.data ?? [], v.frames, v.market?.price ?? [])
  const days = v.feeds.network?.data ?? []
  const latest = days.at(-1)
  const [stamp, setStamp] = useState<string>()
  const day = days.find((d) => d.date === stamp) ?? latest
  const cost = day && bottleneckCost(day)
  const { events, matched, netImports } = v.reductionsData
  const event = events.findLast((e) => e.trade && e.trade.net > 0) ?? events.findLast((e) => e.trade)
  return (
    <>
      <h3>What did wind farms receive?</h3>
      <p>
        Some wind farms need compensation to turn down. Others pay to buy back power they had already
        sold. The agreed bid price decides which way the money goes.
      </p>
      {hour ? (
        <div className="why-block wind-evidence">
          <Kicker>Provisional · {timeWindow(hour.start, hour.end)}</Kicker>
          <BidAmounts bids={hour} />
          <p>
            Elexon recorded <b>{num(hour.mwh)} MWh</b> of wind reductions.{' '}
            {hour.trade && (
              <>
                In that same hour, GB imported <b>{num(hour.trade.imported)} MWh</b> worth about{' '}
                <b>{money(hour.trade.imports, 0)}</b> at the GB index and exported{' '}
                <b>{num(hour.trade.exported)} MWh</b>.{' '}
              </>
            )}
            These payments exclude replacement power. The bids alone don’t tell us why output was cut.
          </p>
          {hour.lastCut && events.some((e) => e.time === hour.lastCut && e.bid) && (
            <More
              onClick={() => {
                v.select('Wind', 'Reductions')
                v.chooseCut(hour.lastCut)
                v.setShowBidPrices(true)
              }}
            >
              See the last cut and payments by farm
            </More>
          )}
        </div>
      ) : (
        <p className="notice">Waiting for two complete half hours of Elexon wind bids.</p>
      )}
      <h4>What did grid bottlenecks cost?</h4>
      <p>
        When a line fills up, the grid operator can pay a wind farm on one side to produce less and a
        generator on the other side to produce more. NESO reports the wider cost separately. Adding the
        two figures would risk counting some payments twice.
      </p>
      {day && cost ? (
        <div className="why-block thermal-evidence">
          <div className="why-heading">
            <Kicker>GB · Thermal constraints</Kicker>
            <label className="why-select">
              <select
                aria-label="Constraint cost date"
                value={day.date}
                onChange={(e) => setStamp(e.target.value)}
              >
                {days.toReversed().map((d) => (
                  <option key={d.date} value={d.date}>
                    {longDay(d.date)}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </label>
          </div>
          <div className="why-number">
            {money(cost.rate, 0)}
            <small>per hour</small>
          </div>
          <p>
            NESO reported a net cost of <b>{money(day.thermal, 0)}</b> over {cost.hours} hours. This
            daily average covers the cost of managing line limits across GB. The avoidable share is
            unknown.
          </p>
          <More
            onClick={() => {
              v.select('Costs', 'Network')
              v.setCostDate(day.date)
            }}
          >
            Open the network cost map
          </More>
        </div>
      ) : (
        <p className="notice">Waiting for NESO’s latest daily cost report.</p>
      )}
      <h4>Were we still importing during wind cuts?</h4>
      {event?.trade && matched ? (
        <>
          <p>
            GB imported more than it exported in{' '}
            <b>
              {netImports} of {matched}
            </b>{' '}
            matched half hours with wind cuts from {gbDay(events[0].time)} to{' '}
            {gbDay(events.at(-1)!.time)}. The latest {netImports ? 'such overlap' : 'matched period'}{' '}
            was at {atTime(event.time)} {zone(event.time)}.
          </p>
          <button
            className="paired-event"
            onClick={() => {
              v.select('Wind', 'Reductions')
              v.chooseCut(event.time)
            }}
          >
            <div>
              <Wind size={17} />
              <span>Wind turned down</span>
              <strong>{unitPower(event.totalMw)}</strong>
            </div>
            <div>
              <Zap size={17} />
              <span>
                {event.trade.net > 0 ? 'Net imports' : event.trade.net < 0 ? 'Net exports' : 'Net flow'}
              </span>
              <strong>{unitPower(event.trade.net)}</strong>
            </div>
            <ChevronRight size={19} />
            <span className="sr">Open this half hour on the map</span>
          </button>
          <p>
            These figures cover the same half hour. They cannot establish that the wind could have
            replaced the imports. The daily cost above is a separate release.
          </p>
        </>
      ) : (
        <p>No recent wind cut has all ten cable readings available for the same half hour.</p>
      )}
      <Continue to="Your bill">Which costs reach my bill?</Continue>
      <div className="why-links">
        <Outside href={references.bids}>Elexon · Wind bids and payments</Outside>
        <Outside href={references.thermal}>NESO · Daily breakdown</Outside>
        <Outside href={references.controls}>Thermal constraints report</Outside>
      </div>
    </>
  )
}

const colours = ['var(--in)', 'var(--sea)', 'var(--violet)', 'var(--out)', '#93a9b8']
function BillChapter() {
  const v = useVoltz()
  const [region, set] = useState(v.region)
  const area = billBreakdown(region)
  const { previous, next, difference, rows } = area
  return (
    <>
      <h3>Where does the money go?</h3>
      <p>
        When a gas plant is the last source needed to meet demand, its bid can set the wholesale price
        even on a windy day. Suppliers buy ahead, so a cheap hour can take months to affect your tariff.
      </p>
      <div className="why-block">
        <div className="why-heading">
          <Kicker>Electricity · 2,500 kWh a year</Kicker>
          <label className="why-select">
            <select
              aria-label="Bill breakdown area"
              value={region}
              onChange={(e) => set(e.target.value)}
            >
              {['GB', ...regions].map((code) => (
                <option key={code} value={code}>
                  {names[code]}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
        <div className="bill-stacks">
          {quarters.map((q, j) => (
            <div key={q.start}>
              <div>
                <span>{q.label}</span>
                <strong>{money(j ? next : previous, 0)}</strong>
              </div>
              <div className="why-stack" aria-hidden="true">
                {rows.map((r, i) => (
                  <i
                    key={r.name}
                    style={{
                      width: (100 * (j ? r.after : r.before)) / Math.max(previous, next) + '%',
                      background: colours[i],
                    }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        <table className="money-table">
          <caption>Ofgem Direct Debit cap · Single-rate electricity</caption>
          <thead>
            <tr>
              <th>Allowance</th>
              <th>Oct – Dec</th>
              <th>Jan – Mar</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.name}>
                <th scope="row">
                  <i style={css({ '--accent': colours[i] })} />
                  {row.name}
                </th>
                <td>{money(row.before, 1)}</td>
                <td>{money(row.after, 1)}</td>
                <td>
                  {Math.abs(row.difference) < 0.05
                    ? '—'
                    : (row.difference > 0 ? '+' : '') + money(row.difference, 1)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="why-verdict">
          Wholesale power accounts for <b>{money(rows[0].difference, 0)}</b> of the{' '}
          <b>{money(difference, 0)}</b> annualised increase at the same usage.
        </p>
        <p>
          Ofgem’s single-rate Direct Debit cap, annualised at each quarter’s rates. Other allowances
          cover supplier earnings, headroom and payment method adjustments. Rounding can affect totals.
        </p>
      </div>
      <h4>Why doesn’t local wind mean a lower tariff?</h4>
      <p>
        Britain has one wholesale market. Ofgem allows for different network costs by area. At the same
        usage, the network allowance for October to December is{' '}
        {money(billBreakdown('_P').rows[1].before, 0)} in northern Scotland and{' '}
        {money(billBreakdown('_C').rows[1].before, 0)} in London.
      </p>
      <More
        onClick={() => {
          v.setRegion(region)
          v.select('Bills')
        }}
      >
        Compare regions at your own usage
      </More>
      <Continue to="Decisions">What can government change?</Continue>
      <div className="why-links">
        <Outside href={references.bill}>Ofgem · Cap models</Outside>
        <Outside href={references.market}>How prices reach your bill</Outside>
        <Outside href={references.choice}>GB market design</Outside>
      </div>
    </>
  )
}

function DecisionChapter() {
  const v = useVoltz()
  return (
    <>
      <h3>Who’s accountable for expensive power?</h3>
      <p>
        The UK government sets policy. NESO plans and operates the system, Ofgem regulates investment
        and the transmission owners build the lines.
      </p>
      <div className="why-block audit">
        <Kicker>National Audit Office · September 2026</Kicker>
        <div className="why-number">
          0 <small>of 11 projects</small>
        </div>
        <p>
          NESO identified three upgrades to speed up for 2030 and eight more where faster delivery could
          reduce costs. By the audit, <b>none had been accelerated substantially</b>. The auditors also
          found that government had yet to show its chosen upgrades were the best way to meet its goals.
        </p>
        <Outside href={references.audit}>Read the independent findings</Outside>
      </div>
      <h4>What could bring costs down?</h4>
      <ol className="fix-list">
        <li>
          <b>Get lines ready alongside wind farms.</b> Ministers and Ofgem could publish delivery dates,
          delays and the cost of each delay. Faster upgrades cost money up front. Ofgem estimated
          households could still be about £30 better off in 2030 than with slower delivery.{' '}
          <a href={references.audit} target="_blank" rel="noreferrer">
            See the comparison <ExternalLink size={12} />
          </a>
        </li>
        <li>
          <b>Use more power near the surplus.</b> NESO can reward flexible demand and storage on the
          constrained side of a line. Charging a battery there can save a wind cut if the service costs
          less than changing generation.{' '}
          <a href={references.controls} target="_blank" rel="noreferrer">
            NESO’s options <ExternalLink size={12} />
          </a>
        </li>
        <li>
          <b>Reflect local limits in trading.</b> The government kept one national wholesale market in
          2025, citing investment certainty. Zonal prices could encourage demand near abundant
          generation, but could also raise prices elsewhere. The current plan instead seeks to
          coordinate grid investment, new connections and cable flows.{' '}
          <a href={references.reform} target="_blank" rel="noreferrer">
            Read the plan <ExternalLink size={12} />
          </a>
        </li>
      </ol>
      <p>
        <b>What to track</b> is the combined cost of electricity, grid upgrades and balancing. A cheaper
        way to manage a bottleneck can help consumers even when the network charge rises.
      </p>
      <Continue to="Grid limits">Check the latest bottleneck cost</Continue>
      <div className="why-links">
        <Outside href={references.choice}>National pricing decision</Outside>
        <Outside href={references.review}>Full audit report</Outside>
        <button className="text-button" onClick={() => v.select('Costs', 'Balancing')}>
          Balancing benchmarks
        </button>
      </div>
    </>
  )
}
