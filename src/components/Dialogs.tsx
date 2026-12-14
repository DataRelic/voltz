import { useEffect, useRef, useState } from 'react'
import { ChevronRight, X } from 'lucide-react'
import { useVoltz, type Dialog } from '../session.tsx'
import { atTime, farmName, flowMw, gw, largeMoney, money, num, unitPower, zone } from '../format.ts'
import {
  estimateDemand,
  estimateTrade,
  exchange,
  findAt,
  linkTotals,
  neighbours,
  output,
  sum,
} from '../../shared/power.ts'
import { HOUR, CYCLE } from '../../shared/snapshot.ts'
import { annualBill, quarters } from '../../shared/bills.ts'
import { benchmarkSource } from '../../shared/benchmark.ts'
import {
  FlowIcon,
  flowBalance,
  flowColour,
  flowDirection,
  Kicker,
  LineItem,
  More,
  Trace,
} from './Atoms.tsx'
import { Sources, Outside } from './Sources.tsx'
import { Explanation } from './Explanation.tsx'
import { BidAmounts } from './BidAmounts.tsx'
import { references } from '../../shared/evidence.ts'

const titles: Record<NonNullable<Dialog>, string> = {
  why: 'Why is electricity so expensive?',
  sources: 'Data sources & methods',
  regions: 'Demand across Britain',
  cuts: 'Wind reductions',
  power: 'How to read the power figures',
  cables: 'Power cables linking Britain to its neighbours',
  trade: 'What is the electricity worth?',
  balances: 'Balancing costs',
  bills: 'What would this home pay?',
}

export function Dialogs() {
  const v = useVoltz()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0
  }, [v.dialog, v.topic])
  if (!v.dialog) return null
  const Component = {
    why: Explanation,
    sources: Sources,
    regions: Regions,
    cuts: WindCuts,
    cables: CableTable,
    trade: Trade,
    balances: Balances,
    bills: Bills,
    power: PowerGuide,
  }[v.dialog]
  const close = () => {
    if (v.reductions) v.setNeighbour(undefined)
    v.setDialog(null)
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      className={'scroll-area' + (v.dialog === 'why' ? ' explainer' : '')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-body">
        <div className="modal-header">
          <h2 id="modal-heading">{titles[v.dialog]}</h2>
          <button className="icon-btn" onClick={close} aria-label="Close dialog">
            <X />
          </button>
        </div>
        <div className="modal-inner">
          <Component />
          {v.dialog !== 'sources' && v.dialog !== 'why' && (
            <More onClick={() => v.open('sources')}>All data sources &amp; update times</More>
          )}
        </div>
      </div>
    </dialog>
  )
}

function PowerGuide() {
  const v = useVoltz()
  const trade = exchange(v.frame)
  const wind = v.frame.fuels.WIND
  const total = output(v.frame)
  return (
    <>
      {v.scene === 'Flows' ? (
        <>
          <Kicker>All ten cables · {atTime(v.time)}</Kicker>
          <LineItem label="Power into Britain" value={num(trade.incoming) + ' MW'} colour="var(--in)" />
          <LineItem
            label="Power out of Britain"
            value={num(trade.outgoing) + ' MW'}
            colour="var(--out)"
          />
          <LineItem label={flowBalance(trade.net)} value={num(Math.abs(trade.net)) + ' MW'} />
          <p>
            Some cables can bring power in while others send it out. The headline shows the difference.
            The map shows the overall direction for each neighbour.
          </p>
          <More onClick={() => v.open('cables')}>Compare individual cables</More>
        </>
      ) : v.scene === 'Demand' ? (
        <>
          <Kicker>Power drawn from Britain’s grid</Kicker>
          <p>
            {v.demand && (
              <>
                In the half hour starting {atTime(v.demand.time)}, grid demand averaged{' '}
                <b>{num(v.demand.value)} MW</b>.{' '}
              </>
            )}
            A home using its own solar panels needs less power from the grid. Exports and power used to
            pump water uphill for storage are counted separately.
          </p>
          <p>
            The map shows the estimated grams of CO₂ released for each unit of electricity people used.
            A lower number means less CO₂ per unit.
          </p>
          <More onClick={() => v.open('regions')}>Compare Scotland, England and Wales</More>
        </>
      ) : v.scene === 'Wind' ? (
        <>
          <Kicker>Wind power and wind speed</Kicker>
          <p>
            {v.forecast ? (
              v.windAtTarget && (
                <>
                  The grid operator expects <b>{num(v.windAtTarget.value)} MW</b> of wind power at{' '}
                  {atTime(v.windAtTarget.time)}.{' '}
                </>
              )
            ) : (
              <>
                Monitored wind farms produced an average of <b>{num(wind)} MW</b> over five minutes
                {total > 0 && (
                  <>, {((100 * wind) / total).toFixed(1)}% of the power recorded at GB stations</>
                )}
                .{' '}
              </>
            )}
            The map shows estimated wind speed in miles per hour, 120 metres above the surface. Arrows
            point where the wind is blowing.
          </p>
          <p>
            Weather, turbine limits and requests from the grid operator can all affect how much power a
            wind farm produces.
          </p>
        </>
      ) : (
        <>
          <Kicker>Generation in Great Britain</Kicker>
          <p>
            In the five minutes starting {atTime(v.time)}, monitored stations in Britain produced an
            average of <b>{num(total)} MW</b>. Each percentage is a share of that total. The solar
            estimate covers panels across Britain and is shown separately.
          </p>
          <p>
            The total leaves out imports. When a storage station pumps water uphill it uses electricity.
            We count its output when the water runs back down to generate power.
          </p>
          <p>
            The station list shows how much each site was designed to produce. Switch to planned power
            to see what stations said they expected to produce for a particular half hour.
          </p>
        </>
      )}
      <h3>How much is a gigawatt?</h3>
      <p>
        Power is the rate at which electricity is produced or used. One gigawatt (GW) equals 1,000
        megawatts (MW). Running a million 1 kW heaters at once would draw 1 GW.
      </p>
      <h3>What does the extra “h” mean?</h3>
      <p>
        A 1 kW heater running for an hour uses one kilowatt-hour (kWh). That’s one unit on your
        electricity bill. One megawatt-hour (MWh) is 1,000 units. One gigawatt-hour (GWh) is a million
        units.
      </p>
      {v.scene === 'Flows' && (
        <p>
          Grid frequency tells us how closely supply and demand match. The grid operator aims for 50
          cycles per second (50 Hz).
        </p>
      )}
    </>
  )
}

function CableTable() {
  const v = useVoltz()
  const past = v.reductions
  const links = past ? v.cut?.links : v.frame.links
  if (!links) return <p>No matching cable observations.</p>
  const time = past ? v.cut!.time : v.time
  const Row = past ? 'div' : 'button'
  const rows = neighbours
    .flatMap((n) => n.cables.map((c) => ({ n, c, mw: links[c.id] })))
    .sort(
      (a, b) =>
        Number(past && b.n.slug === v.neighbour) - Number(past && a.n.slug === v.neighbour) ||
        Math.abs(b.mw) - Math.abs(a.mw),
    )
  const { imported, exported } = linkTotals(v.frames)
  return (
    <>
      <Kicker>
        Measured in Britain · {atTime(time)} {zone(time)}
      </Kicker>
      <p>
        {past
          ? v.cut?.transfer?.links
            ? 'NESO half-hour averages during this wind reduction.'
            : 'Elexon half-hour averages from six five-minute readings during this wind reduction.'
          : 'Five-minute average power.'}{' '}
        Each row shows which way power moved and how much the cable was designed to carry.
      </p>
      <div className="table-head cable-row">
        <span>Cable</span>
        <span>Flow</span>
        <span>Maximum</span>
      </div>
      {rows.map(({ n, c, mw }) => (
        <Row
          key={c.id}
          className={'cable-row' + (past && v.neighbour === n.slug ? ' marked' : '')}
          onClick={past ? undefined : () => v.showLink(n.slug)}
        >
          <span>
            {c.name}
            <small>{n.name}</small>
          </span>
          <div className="cable-value" style={{ color: flowColour(mw) }}>
            <b style={{ color: 'inherit' }}>
              <FlowIcon value={mw} size={15} />
              {flowMw(mw)} MW
            </b>
            <small>{flowDirection(mw)}</small>
          </div>
          <span>{num(c.capacity)} MW</span>
          {!past && <ChevronRight size={14} />}
        </Row>
      ))}
      {!past && (
        <>
          <h3>Energy over the last 24 hours</h3>
          <p>
            {gw(imported)} GWh entered Britain and {gw(exported)} GWh left, across {v.frames.length} of
            288 possible readings to {atTime(v.current + CYCLE)}. A gigawatt-hour (GWh) is a million
            household units of electricity. Cables to the same country can carry power in opposite
            directions. The map shows the difference.
          </p>
        </>
      )}
      <p>
        The cable routes on the map are approximate. Northern Ireland shares an electricity market with
        Ireland. Both are outside the Great Britain grid.
      </p>
    </>
  )
}

function DatedRows({
  time,
  series,
  choose,
  label,
}: {
  time: string
  series: { time: string }[]
  choose: (time: string) => void
  label: string
}) {
  return (
    <label className="dated-select">
      {label}
      <select aria-label={label} value={time} onChange={(e) => choose(e.target.value)}>
        {series.toReversed().map((d) => (
          <option key={d.time} value={d.time}>
            {atTime(d.time)} {zone(d.time)}
          </option>
        ))}
      </select>
    </label>
  )
}

function WindCuts() {
  const v = useVoltz()
  const { events: recorded, matched, netImports, netExports } = v.reductionsData
  const d = v.cut
  if (!d) return <p>No wind reductions in the available records.</p>
  return (
    <>
      <DatedRows label="Reported half hour" series={recorded} time={d.time} choose={v.chooseCut} />
      <div className="modal-metric reduction-metric">
        {num(d.totalMw)} <small>MW turned down</small>
      </div>
      <p>
        That works out to {num(d.totalMw / 2)} MWh over half an hour.{' '}
        {d.provisional
          ? 'Elexon’s provisional bids cover this period ahead of the daily NESO report.'
          : 'NESO published these accepted changes to wind output after delivery.'}
      </p>
      {d.bid && (
        <>
          <h3>Who paid whom?</h3>
          <BidAmounts bids={d.bid} />
          <p>
            Each accepted bid has its own price. A negative bid pays the wind farm to turn down. A
            positive bid means the farm pays to buy back power it had sold. Elexon’s figures are
            provisional. They exclude payments for replacement power.
          </p>
          <details>
            <summary>
              Check {d.bid.sites.length} wind {d.bid.sites.length === 1 ? 'farm' : 'farms'} by payment
            </summary>
            <table className="money-table">
              <caption>Half-hour bid payments · Elexon</caption>
              <thead>
                <tr>
                  <th>Farm</th>
                  <th>Received</th>
                  <th>Paid back</th>
                </tr>
              </thead>
              <tbody>
                {d.bid.sites.map((s) => (
                  <tr key={s.code}>
                    <th scope="row">
                      {farmName(
                        s.code,
                        d.sites.find((f) => f.code === s.code)?.name ?? s.code,
                        v.farms.get(s.code)?.name,
                      )}
                    </th>
                    <td>{money(s.received, 0)}</td>
                    <td>{money(s.returned, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Outside href={references.cashflows}>Elexon · Indicative bid payments</Outside>
            <Outside href={references.bidSign}>How the signs work</Outside>
          </details>
        </>
      )}
      <h3>Was Britain importing at the time?</h3>
      {d.trade ? (
        <>
          <LineItem label="Into GB" value={flowMw(d.trade.incoming) + ' MW'} colour="var(--in)" />
          <LineItem label="Out of GB" value={flowMw(d.trade.outgoing) + ' MW'} colour="var(--out)" />
          <LineItem label={flowBalance(d.trade.net)} value={flowMw(d.trade.net) + ' MW'} />
          <More onClick={() => v.open('cables')}>Inspect all 10 readings</More>
        </>
      ) : (
        <p>The cable readings are incomplete for this period.</p>
      )}
      {matched > 0 && (
        <p>
          Between {atTime(recorded[0].time)} and {atTime(recorded.at(-1)!.time)}, {matched} of{' '}
          {recorded.length} half hours with recorded cuts had all ten cable readings. More power came
          into Britain in {netImports} of them and more went out in {netExports}.
          {matched - netImports - netExports > 0 ? ' The rest were balanced.' : ''}
        </p>
      )}
      <p>
        We use the same half hour for wind and cable readings. Daily NESO reports take priority. For
        newer periods we average six five-minute Elexon readings per cable. A network limit in one part
        of Britain can coincide with demand elsewhere. The data cannot tell us whether more wind
        generation could have replaced imports.
      </p>
      <Kicker>Largest reported reductions</Kicker>
      {d.sites.map((farm) => {
        const site = v.farms.get(farm.code)
        const row = (
          <LineItem
            label={site?.name ?? farm.name}
            note={farm.code}
            value={
              <>
                {farm.mw < 1 ? farm.mw.toFixed(2) : num(farm.mw)} MW{site && <ChevronRight size={14} />}
              </>
            }
          />
        )
        return site ? (
          <button
            className="farm-link"
            key={farm.code}
            onClick={() => {
              v.select('Generation')
              v.showStation(site)
            }}
          >
            {row}
          </button>
        ) : (
          <div key={farm.code}>{row}</div>
        )
      })}
      <p>
        The list shows up to ten farms by MW. NESO covers units in its wind forecasts. Elexon identifies
        wind units in its register. Neither feed gives a reason for each cut. Only half hours with
        reported reductions are listed.
      </p>
    </>
  )
}

function Regions() {
  const v = useVoltz()
  const transfers = v.feeds.transfers?.data ?? []
  const [stamp, choose] = useState<string>()
  const transfer = transfers.find((r) => r.time === stamp) ?? transfers.at(-1)
  const demand = v.demand
  const fc = v.demandForecast
  const peak = fc.toSorted((a, b) => b.value - a.value)[0]
  const region = v.regional
  return (
    <>
      <Kicker>Electricity drawn from the GB grid</Kicker>
      {demand && (
        <LineItem label="Observed in GB" note={atTime(demand.time)} value={unitPower(demand.value)} />
      )}
      {peak && (
        <>
          <LineItem
            label="Forecast peak · next 24h"
            note={atTime(peak.time)}
            value={unitPower(peak.value)}
          />
          <Trace values={fc.map((p) => p.value)} color="var(--sea)" />
          <div className="caption">
            <span>{atTime(fc[0].time)}</span>
            <span>{atTime(fc.at(-1)!.time)}</span>
          </div>
        </>
      )}
      <p>
        Local generators such as rooftop panels reduce how much power we need from the grid. This figure
        leaves out exports, electricity used to pump water into storage and power used by station
        transformers.
      </p>
      <h3>What each nation is using</h3>
      {region ? (
        <>
          <p>
            The grid operator estimates the sources of electricity used in each nation at{' '}
            {atTime(region.time)}, including power from elsewhere. These are the four largest sources.
            The number above them shows grams of CO₂ released per unit of electricity used. Lower means
            less CO₂.
          </p>
          <div className="nation-grid">
            {(['Scotland', 'England', 'Wales'] as const).map((n) => {
              const mix = region.nations[n]
              if (!mix)
                return (
                  <div key={n}>
                    {n}
                    <p>Unavailable</p>
                  </div>
                )
              const top = Object.entries(mix.mix)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 4)
              return (
                <div key={n}>
                  <h4>{n}</h4>
                  <strong>
                    {mix.intensity} <small>gCO₂/kWh</small>
                  </strong>
                  {top.map(([fuel, pct]) => (
                    <div className="nation-row" key={fuel}>
                      <span>{fuel}</span>
                      <b>{pct.toFixed(1)}%</b>
                    </div>
                  ))}
                </div>
              )
            })}
          </div>
        </>
      ) : (
        <p>No regional estimates for this period.</p>
      )}
      <h3>Scotland and the rest of GB</h3>
      {transfer ? (
        <>
          <DatedRows series={transfers} choose={choose} time={transfer.time} label="NESO half hour" />
          <LineItem
            label={
              transfer.scottishTransfer > 0
                ? 'Scotland → England & Wales'
                : transfer.scottishTransfer < 0
                  ? 'England & Wales → Scotland'
                  : 'Across the Scottish border'
            }
            value={unitPower(transfer.scottishTransfer)}
            colour="var(--in)"
          />
          <LineItem
            label="Scottish demand"
            note="GB demand minus England and Wales"
            value={
              (transfer.demand < transfer.englandWalesDemand ? '−' : '') +
              unitPower(transfer.demand - transfer.englandWalesDemand)
            }
          />
          <LineItem label="England & Wales demand" value={unitPower(transfer.englandWalesDemand)} />
          <LineItem label="GB national demand" value={unitPower(transfer.demand)} />
          <p>
            These figures come from a separate daily report. Electricity crossing the Scottish border
            may have originally come from another country.
          </p>
          <More onClick={() => v.select('Bills')}>Compare household electricity prices</More>
        </>
      ) : (
        <p>The daily transfer series is unavailable.</p>
      )}
    </>
  )
}

function Trade() {
  const v = useVoltz()
  const prices = v.market?.price ?? []
  const national = estimateDemand(v.market?.demand ?? [], prices)
  const d = estimateTrade(v.frames, prices)
  const history = v.frames.filter((f) => findAt(prices, Date.parse(f.time), HOUR / 2))
  const { imported, exported } = linkTotals(history)
  return (
    <>
      <h3>The price suppliers see</h3>
      <p>
        Suppliers buy power on the wholesale market. We use a short-term trading price called the APX GB
        index. It changes every half hour. A household bill also covers the wires, the supplier’s costs
        and other charges.
      </p>
      <p>
        One megawatt-hour (MWh) is 1,000 kilowatt-hours (kWh). Divide pounds per MWh by ten to get pence
        per kWh. For example, £100 per MWh means 10p for one unit on your meter.
      </p>
      {prices.some((point) => point.value < 0) && (
        <p>
          When there’s more power available than buyers want, the wholesale price can fall below zero.
          Some sellers then pay buyers to take electricity. Your own plan determines what you pay at
          home.
        </p>
      )}
      <Kicker>Estimated value of GB grid demand</Kicker>
      <More onClick={() => v.explain()}>Why import power?</More>
      {national?.matched ? (
        <>
          <LineItem
            label="Electricity drawn from the grid"
            note={gw(national.mwh) + ' GWh valued'}
            value={money(national.cost)}
          />
          <p>
            We matched {national.matched} of the 48 half hours ending at {atTime(national.end)} to the
            GB wholesale price. For each half hour we multiply the average power in megawatts (MW) by
            half an hour, then multiply that energy by the price per MWh.
          </p>
        </>
      ) : (
        <p>No matched national demand and price readings.</p>
      )}
      <p>
        The estimate covers grid demand. Imports can supply that same demand, so adding the figures
        below would count some electricity twice.
      </p>
      <Kicker>Imports and exports · 24h to {atTime(v.current + CYCLE)}</Kicker>
      <p>
        These are estimates of wholesale value. Public readings cannot tell us what buyers and sellers
        actually paid.
      </p>
      {d.matched > 0 && (
        <>
          <LineItem label="Imports" note={gw(imported) + ' GWh valued'} value={largeMoney(d.imports)} />
          <LineItem label="Exports" note={gw(exported) + ' GWh valued'} value={largeMoney(d.exports)} />
          <LineItem label="Imports minus exports" value={money(d.imports - d.exports)} />
          <p>
            {d.imports === d.exports ? (
              'Both values were equal.'
            ) : (
              <>
                At GB prices, {d.imports > d.exports ? 'imports' : 'exports'} were worth more over the
                periods we could price.
              </>
            )}
          </p>
        </>
      )}
      <h3>How the estimate works</h3>
      <p>
        We total all the electricity coming in and going out separately. For each five-minute reading on
        each cable, we divide the average power in MW by 12 to get MWh. We multiply by the APX index for
        the matching half hour. A price below zero gives a negative value.
      </p>
      <p>
        {d.matched} of 288 possible periods have both prices and flows. Missing periods are excluded.
        This leaves out individual contracts, income from price differences between markets and network
        charges. These estimates cannot tell us how much the government spent, how much profit anyone
        made or what a household paid.
      </p>
      <p>
        The European prices are agreed a day earlier and shown in euros. Norway covers the south (NO2)
        and Denmark covers the west (DK1). The GB price covers later trades in pounds. The prices apply
        to each market as a whole. A specific buyer may have paid a different price.
      </p>
    </>
  )
}

function Balances() {
  const v = useVoltz()
  const days = v.feeds.balancing?.data ?? []
  const boundaries = v.feeds.constraints?.data ?? []
  return (
    <>
      <h3>Keeping the grid in balance</h3>
      <p>
        Britain’s grid operator, NESO, pays generators to produce more or less power and customers to
        change when they use it. This helps keep supply and demand equal and avoids overloading lines.
        NESO compares the monthly bill for this work with a model of what it would typically cost. That
        estimate uses wholesale prices and the share of wind power. Faults and closed lines can make the
        real cost higher.
      </p>
      <p>
        For example, the October 2026 report describes high wind output in the north and restrictions on
        moving that electricity south. It reports £745m of balancing costs against a £455m estimate. The
        £290m difference alone cannot tell us how much could have been avoided.
      </p>
      <Outside href={benchmarkSource}>NESO monthly report</Outside>
      <h3>Daily subtotals</h3>
      <p>
        The daily chart shows the sum of six services. Some payments go back to the grid operator and
        reduce the cost. The monthly figures include further adjustments, so adding up individual days
        can give a different answer.
      </p>
      <p>
        The operator matches supply to demand and keeps the grid close to 50 cycles per second (50 Hz).
        It also pays for backup that can raise or lower the power available at short notice. The
        remaining categories cover grid limits and other services.
      </p>
      {days.length > 0 && (
        <LineItem
          label={days.length + ' complete days'}
          note={days[0].date + ' to ' + days.at(-1)!.date}
          value={largeMoney(sum(days.map((d) => d.costGbp)))}
        />
      )}
      <h3>Why NESO intervenes</h3>
      <p>
        Power lines heat up as they carry more electricity. To stop them overheating, NESO can ask a
        generator on one side of a busy line to turn down and another on the other side to turn up.
        These are called thermal constraints.
      </p>
      <p>
        The operator also pays to keep voltage steady, slow sudden changes to the grid’s frequency
        (inertia) and limit how much power could be lost if a large plant or cable failed. NESO
        publishes these costs separately. It can revise how it groups costs, so the grid limits figure
        can differ between reports for the same day.
      </p>
      <Outside href="https://www.neso.energy/data-portal/constraint-breakdown">
        Constraint breakdown
      </Outside>
      <h3>What the six areas on the map mean</h3>
      <p>
        Each line marks a group of power routes between areas. The amount is the cost of keeping those
        routes within their limits. It covers only part of the national figure and cannot tell us how
        much a particular wind farm received.
      </p>
      <Outside href="https://www.neso.energy/data-portal/thermal-constraint-costs">
        NESO boundary map and costs
      </Outside>
      {boundaries.length > 0 && (
        <p>
          Last boundary data covers {boundaries.at(-1)!.date}. The latest complete daily subtotal may
          have a different date.
        </p>
      )}
    </>
  )
}

function Bills() {
  const v = useVoltz()
  const values = quarters.map((_, i) => annualBill(v.region, v.usage, i))
  const bill = values[v.quarter]
  return (
    <>
      <h3>One home, one year of electricity</h3>
      <p>
        At {bill.name} rates for {quarters[v.quarter].label}, a household using{' '}
        <b>{num(v.usage)} kWh</b> a year would pay <b>{money(bill.total)}</b> if those prices lasted all
        year. This covers everyone in the home. Gas is separate.
      </p>
      <p>
        A kilowatt-hour (kWh) is one unit on your electricity bill. Multiply the units used by the price
        per unit ({bill.unit.toFixed(2)}p), then add the standing charge ({bill.standing.toFixed(2)}p a
        day) for 365 days. We use the full rates before rounding them for display. Dividing by 12 gives{' '}
        {money(bill.total / 12)} per month on average.
      </p>
      <h3>What if prices change?</h3>
      <p>
        Ofgem sets a price cap every three months. It limits rates on a standard variable plan. There’s
        no limit on your total bill. Both examples use Direct Debit and a single electricity price all
        day.
      </p>
      <Kicker>
        {bill.name} rates · {num(v.usage)} kWh a year
      </Kicker>
      {values.map((row, i) => (
        <LineItem
          key={i}
          label={quarters[i].label}
          note={row.unit.toFixed(2) + 'p/kWh + ' + row.standing.toFixed(2) + 'p/day'}
          value={money(row.total) + ' a year'}
        />
      ))}
      <h3>Why can prices differ from one area to the next?</h3>
      <p>
        Suppliers buy electricity in one market across Great Britain, even if you live next to a wind
        farm. The cost of getting power to homes varies by area. Ofgem takes local network costs into
        account when setting the cap.
      </p>
      <More onClick={() => v.explain('Your bill')}>Where does the money go?</More>
      <h3>What does the GB average mean?</h3>
      <p>
        We use Ofgem’s average prices across Great Britain and the yearly use you choose. This is an
        example bill. We don’t average what households actually paid.
      </p>
      <p>
        For each region, Ofgem publishes the yearly cost at zero use and at 2,500 kWh. The first gives
        the fixed cost. Dividing the difference by 2,500 gives the price per unit. Both periods include
        the temporary 0% electricity VAT rate. Map boundaries are approximate.
      </p>
      <Outside href="https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-unit-rates-and-standing-charges">
        Ofgem rates and charges
      </Outside>
      <Outside href="https://www.gov.uk/guidance/vat-on-fuel-and-power-notice-70119">
        HMRC electricity VAT
      </Outside>
      <Outside href="https://www.gov.uk/government/publications/review-of-electricity-market-arrangements-rema-summer-update-2025/review-of-electricity-market-arrangements-rema-summer-update-2025-accessible-webpage">
        GB electricity market arrangements
      </Outside>
    </>
  )
}
