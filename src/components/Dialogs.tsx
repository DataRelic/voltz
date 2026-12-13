import { useEffect, useRef, useState } from 'react'
import { ChevronRight, X } from 'lucide-react'
import { useVoltz, type Dialog } from '../session.tsx'
import { atTime, farmName, flowMw, gw, largeMoney, money, num, unitPower, zone } from '../format.ts'
import {
  estimateDemand,
  estimateTrade,
  findAt,
  linkTotals,
  neighbours,
  sum,
} from '../../shared/power.ts'
import { HOUR, CYCLE } from '../../shared/snapshot.ts'
import { annualBill, quarters } from '../../shared/bills.ts'
import { benchmarkSource } from '../../shared/benchmark.ts'
import { FlowIcon, flowColour, flowDirection, Kicker, LineItem, More, Trace } from './Atoms.tsx'
import { Sources, Outside } from './Sources.tsx'
import { Explanation } from './Explanation.tsx'
import { BidAmounts } from './BidAmounts.tsx'
import { references } from '../../shared/evidence.ts'

const titles: Record<NonNullable<Dialog>, string> = {
  why: 'Why is electricity so expensive?',
  sources: 'Data sources & methods',
  regions: 'Demand across Britain',
  cuts: 'Wind reductions',
  cables: 'Interconnectors',
  trade: 'Wholesale value estimates',
  balances: 'Balancing costs',
  bills: 'Understanding regional bills',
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
        GB end · {atTime(time)} {zone(time)}
      </Kicker>
      <p>
        {past
          ? v.cut?.transfer?.links
            ? 'NESO half-hour averages during this wind reduction.'
            : 'Elexon half-hour averages from six five-minute readings during this wind reduction.'
          : 'Five-minute average power.'}{' '}
        Each line shows the direction of metered flow and the cable’s rated capacity.
      </p>
      <div className="table-head cable-row">
        <span>Link</span>
        <span>Flow</span>
        <span>Rating</span>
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
            288 possible readings to {atTime(v.current + CYCLE)}. The map combines the cables for each
            neighbour, so individual flows can cancel out.
          </p>
        </>
      )}
      <p>
        Arcs connect approximate endpoints. They show direction, not surveyed seabed routes. Northern
        Ireland operates in the all-island electricity market with Ireland.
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
          <LineItem
            label={d.trade.net > 0 ? 'Net imports' : d.trade.net < 0 ? 'Net exports' : 'Net flow'}
            value={flowMw(d.trade.net) + ' MW'}
          />
          <More onClick={() => v.open('cables')}>Inspect all 10 readings</More>
        </>
      ) : (
        <p>The cable readings are incomplete for this period.</p>
      )}
      {matched > 0 && (
        <p>
          Between {atTime(recorded[0].time)} and {atTime(recorded.at(-1)!.time)}, {matched} of{' '}
          {recorded.length} half hours with recorded cuts had all ten cable readings. GB was a net
          importer in {netImports} and a net exporter in {netExports}.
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
  const demand = findAt(v.market?.demand, v.time, 2 * HOUR)
  const fc = v.market?.demandForecast ?? []
  const peak = fc.toSorted((a, b) => b.value - a.value)[0]
  const region = v.regional
  return (
    <>
      <Kicker>National demand</Kicker>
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
        National demand excludes pumped storage, station transformers and electricity sent through
        interconnectors. Local generation reduces the need for grid supply.
      </p>
      <h3>What each nation is using</h3>
      {region ? (
        <>
          <p>
            NESO’s model estimates the fuel mix of electricity consumed at {atTime(region.time)}. It
            follows power across regions, so its percentages describe consumption.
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
                  : 'Scottish transfer'
            }
            value={unitPower(transfer.scottishTransfer)}
            colour="var(--in)"
          />
          <LineItem
            label="Scottish demand"
            note="GB less England & Wales"
            value={
              (transfer.demand < transfer.englandWalesDemand ? '−' : '') +
              unitPower(transfer.demand - transfer.englandWalesDemand)
            }
          />
          <LineItem label="England & Wales demand" value={unitPower(transfer.englandWalesDemand)} />
          <LineItem label="GB national demand" value={unitPower(transfer.demand)} />
          <p>
            These figures come from the daily update. The transfer measures power crossing the boundary.
            It can include power arriving via other connections.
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
      <Kicker>Electricity used in Great Britain</Kicker>
      <More onClick={() => v.explain()}>Why import power?</More>
      {national?.matched ? (
        <>
          <LineItem
            label="National demand"
            note={gw(national.mwh) + ' GWh valued'}
            value={money(national.cost)}
          />
          <p>
            We matched {national.matched} of the 48 half hours ending at {atTime(national.end)} to the
            APX GB index. Each half-hour average demand in MW is multiplied by 0.5 hours and then by its
            £/MWh price.
          </p>
        </>
      ) : (
        <p>No matched national demand and price readings.</p>
      )}
      <p>
        The estimate covers grid demand. Imports can supply that same demand, so adding the figures
        below would count some electricity twice.
      </p>
      <Kicker>Cross-border flows · 24h to {atTime(v.current + CYCLE)}</Kicker>
      <p>
        These are estimates of wholesale value. Public readings cannot tell us what buyers and sellers
        actually paid.
      </p>
      {d.matched > 0 && (
        <>
          <LineItem label="Imports" note={gw(imported) + ' GWh valued'} value={largeMoney(d.imports)} />
          <LineItem label="Exports" note={gw(exported) + ' GWh valued'} value={largeMoney(d.exports)} />
          <LineItem label="Net import value" value={money(d.imports - d.exports)} />
        </>
      )}
      <h3>How the estimate works</h3>
      <p>
        For each cable and each five-minute interval, average MW divided by 12 gives MWh. We multiply
        this by the APX GB short-term index for the matching half hour. A negative market price
        contributes a negative value. We add imports and exports separately before taking the
        difference.
      </p>
      <p>
        {d.matched} of 288 possible periods have both prices and flows. Missing periods are excluded.
        The calculation omits contract terms, congestion revenue and network charges. It cannot measure
        government spending, corporate profits or a consumer bill.
      </p>
      <p>
        The European map shows day-ahead prices in euros, including the NO2 and DK1 bidding zones. GB
        uses a different product in pounds. Neither series is a cable transaction price.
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
        NESO pays for changes in generation or demand to balance the system and keep power within
        network limits. The benchmark estimates monthly costs using wind penetration and wholesale
        prices. The gap also reflects conditions the benchmark misses, including outages.
      </p>
      <p>
        For example, the October 2026 report describes high wind output in the north and restrictions on
        moving that electricity south. It reports £745m of balancing costs against £455m. The £290m
        difference alone cannot tell us how much could have been avoided.
      </p>
      <Outside href={benchmarkSource}>NESO monthly report</Outside>
      <h3>Daily subtotals</h3>
      <p>
        We add six published categories for each complete settlement day. They cover energy imbalance,
        frequency control, positive and negative reserve, constraints and other services. Monthly
        reports are reconciled separately.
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
        Thermal limits restrict the power that circuits can carry. Voltage control holds voltage within
        its allowed range. Inertia slows changes in frequency. Operators can also limit how much
        generation might disappear in a single event.
      </p>
      <p>
        The nationwide constraint breakdown is published separately. Its figures can differ from the
        constraints line in daily balancing data, even for the same day. NESO can reclassify actions
        after the event.
      </p>
      <Outside href="https://www.neso.energy/data-portal/constraint-breakdown">
        Constraint breakdown
      </Outside>
      <h3>Thermal constraints</h3>
      <p>
        All six published boundary groups are shown when available. They measure the cost of managing
        limits on power transfer. They cannot tell us how much any particular wind farm was paid.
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
  return (
    <>
      <More onClick={() => v.explain('Your bill')}>Where does the money go?</More>
      <Kicker>
        {values[0].name} · {num(v.usage)} kWh a year
      </Kicker>
      {values.map((row, i) => (
        <LineItem
          key={i}
          label={quarters[i].label}
          note={row.unit.toFixed(2) + 'p/kWh + ' + row.standing.toFixed(2) + 'p/day'}
          value={money(row.total)}
        />
      ))}
      <h3>Why generating more nearby doesn’t guarantee a lower bill</h3>
      <p>
        Great Britain shares a national wholesale market. Ofgem’s cap for default tariffs includes
        wholesale energy alongside other costs, such as distribution networks, supplier operations and
        policy costs. Some costs vary by region. A station nearby doesn’t set your household tariff.
      </p>
      <p>
        We use the single-rate Direct Debit electricity benchmark for each distribution area. We take
        Ofgem’s annual nil-use charge, then divide the extra charge at 2,500 kWh by 2,500 for the unit
        rate. The GB average uses Ofgem’s published average rates.
      </p>
      <p>
        These figures show what a year at one quarter’s rates would cost. They include the temporary 0%
        electricity VAT rate for both quarters. Actual bills depend on your tariff, usage and changes
        during the year. Distribution boundaries are approximate.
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
