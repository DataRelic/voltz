import { useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Share2,
  Wind,
  Zap,
} from 'lucide-react'
import { billBreakdown, bottleneckCost, latestWindHour, references } from '../../shared/evidence.ts'
import { names, quarters, regions } from '../../shared/bills.ts'
import { topics, useVoltz, type Topic } from '../session.tsx'
import { atTime, gbDay, longDay, money, num, timeWindow, unitPower, zone } from '../format.ts'
import { css, flowBalance, Kicker, More, Tabs } from './Atoms.tsx'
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
            {v.savedHour ? 'Saved estimate' : 'Estimated value'} · {timeWindow(h.start, h.end)}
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
            The figure beside the Voltz logo estimates what all the electricity coming into Britain was
            worth at GB wholesale prices. It covers the latest full hour with prices, even during
            replay. The readings don’t show what traders paid or how much the government spent.
          </p>
          <button className="share-trigger" onClick={() => v.open('shareLatest')}>
            <Share2 size={15} /> Share this hour
          </button>
          {h.imports < 0 || h.exports < 0 ? (
            <p>
              When wholesale prices fall below zero, the estimated value can be negative. The arrows
              still show which way the electricity travelled.
            </p>
          ) : null}
          <details>
            <summary>Check the calculation by cable</summary>
            <p>
              For each of 12 five-minute readings, we divide MW by 12 to get MWh and multiply by the
              matching GB wholesale price (the APX index) in pounds per MWh. We total each direction
              separately before rounding. A megawatt-hour (MWh) is 1,000 units on a household bill.
            </p>
            <table className="money-table">
              <caption>Estimated value at GB wholesale prices</caption>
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
        When the grid operator asks wind farms to produce less, some receive compensation. Others pay to
        buy back power they had already sold. The price each farm agreed decides which way the money
        goes.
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
                <b>{money(hour.trade.imports, 0)}</b> at GB wholesale prices and exported{' '}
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
            <Kicker>GB · Avoiding line overloads</Kicker>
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
            After repayments, the grid operator reported a cost of <b>{money(day.thermal, 0)}</b> over{' '}
            {cost.hours} hours. This daily average covers the cost of managing line limits across GB.
            The avoidable share is unknown.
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
              <span>{flowBalance(event.trade.net)}</span>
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
  const [region, set] = useState(v.bill.region)
  const area = billBreakdown(region)
  const { previous, next, difference, rows } = area
  return (
    <>
      <h3>Where does the money go?</h3>
      <p>
        When a gas power station is needed to meet demand, it can set the wholesale price of
        electricity. Higher gas prices can then raise the cost of electricity even for a home with no
        gas supply. Suppliers buy ahead, so changes can take months to reach a household tariff.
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
                  {code === 'GB' ? 'GB average rates' : names[code]}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
        <p>
          Each figure holds that period’s prices steady for a year. On Bills, choose{' '}
          <b>Last 12 months</b> to include price changes.
          {v.bill.electricity.usage !== 2500 && (
            <>
              {' '}
              This example uses 2,500 kWh. Your calculator is set to {num(
                v.bill.electricity.usage,
              )}{' '}
              kWh.
            </>
          )}
        </p>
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
          <caption>Yearly costs included in Ofgem’s Direct Debit price cap</caption>
          <thead>
            <tr>
              <th>What you pay for</th>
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
          The same home would pay <b>{money(difference, 0)} more a year</b> at the new rates. The cost
          of buying electricity accounts for <b>{money(rows[0].difference, 0)}</b> of that rise.
        </p>
        <p>
          These figures assume one price per unit all day. Other supplier costs include earnings, an
          allowance for unexpected costs and adjustments for how you pay. Figures are rounded.
        </p>
      </div>
      <h4>Why can bills stay high near a wind farm?</h4>
      <p>
        Britain has one wholesale market. The cost of getting power to homes varies by area. Using
        October to December rates for a year, the example home would pay{' '}
        {money(billBreakdown('_P').rows[1].before, 0)} for the grid in northern Scotland and{' '}
        {money(billBreakdown('_C').rows[1].before, 0)} in London.
      </p>
      <More
        onClick={() => {
          v.bill.setRegion(region)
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
        The UK government sets policy. The grid operator, NESO, plans and runs the system. Ofgem
        regulates investment and the companies that own the network build the lines.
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
          <b>Use spare wind power locally.</b> When the lines south are full, NESO could pay businesses
          nearby to shift their electricity use or charge batteries. That can save money if it costs
          less than paying a wind farm to turn down and buying replacement power.{' '}
          <a href={references.controls} target="_blank" rel="noreferrer">
            NESO’s options <ExternalLink size={12} />
          </a>
        </li>
        <li>
          <b>Consider local wholesale prices.</b> In 2025 the government kept one national market to
          give investors certainty. Lower prices near wind farms could encourage businesses to use spare
          power there. Prices elsewhere could rise. The government’s plan focuses on coordinating new
          power lines, connections and flows through cables.{' '}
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
          Compare grid costs and estimates
        </button>
      </div>
    </>
  )
}
