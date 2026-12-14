import type { GridFrame, TimedValue } from './grid.ts'
import type { ConstraintDay, WindBids } from './neso.ts'
import { CYCLE, HOUR } from './snapshot.ts'
import { settlementHours } from './settlement.ts'
import { cables, findAt, sum } from './power.ts'
import components from './allowances.json' with { type: 'json' }

// The signed GB index prices each five-minute interval. Neither the rates nor
// the transaction counterparties of the individual contracts are public here.
interface ValuedCable {
  id: string
  name: string
  imported: number
  exported: number
  imports: number
  exports: number
}

export function latestPricedHour(grid: GridFrame[], prices: TimedValue[]) {
  const last = grid.at(-1)
  if (!last || !prices.length) return
  const newest = Date.parse(last.time)
  const steps = HOUR / CYCLE
  // Only fall back by up to one hour if the latest prices have not arrived.
  for (let i = grid.length - 1; i >= steps - 1; i--) {
    const t = Date.parse(grid[i].time)
    if (newest - t > HOUR) break
    const frames = grid.slice(i - steps + 1, i + 1)
    const end = t + CYCLE
    const start = end - HOUR
    const rows = new Map<string, ValuedCable>()
    const rates: TimedValue[] = []
    let complete = true
    for (const [j, frame] of frames.entries()) {
      const at = start + j * CYCLE
      const price = findAt(prices, at, HOUR / 2)
      if (
        Date.parse(frame.time) !== at ||
        !price ||
        !Number.isFinite(price.value) ||
        (Math.floor(at / (HOUR / 2)) * HOUR) / 2 !== Date.parse(price.time) ||
        cables.some((c) => !Number.isFinite(frame.links[c.id]))
      ) {
        complete = false
        break
      }
      if (rates.at(-1)?.time !== price.time) rates.push(price)
      for (const [id, mw] of Object.entries(frame.links)) {
        if (!Number.isFinite(mw)) return
        const row = rows.get(id) ?? {
          id,
          name: cables.find((c) => c.id === id)?.name ?? id,
          imported: 0,
          exported: 0,
          imports: 0,
          exports: 0,
        }
        const mwh = Math.abs(mw) / steps
        if (mw > 0) {
          row.imported += mwh
          row.imports += mwh * price.value
        } else if (mw < 0) {
          row.exported += mwh
          row.exports += mwh * price.value
        }
        rows.set(id, row)
      }
    }
    if (!complete) continue
    const links = [...rows.values()].sort((a, b) => b.imported - a.imported || b.exported - a.exported)
    return {
      start,
      end,
      links,
      rates,
      imported: sum(links.map((l) => l.imported)),
      exported: sum(links.map((l) => l.exported)),
      imports: sum(links.map((l) => l.imports)),
      exports: sum(links.map((l) => l.exports)),
      behind: newest - t,
    }
  }
}

export type PricedHour = NonNullable<ReturnType<typeof latestPricedHour>>

/** A replayed five-minute interval must be the final reading on its card. */
export function replayHour(grid: GridFrame[], prices: TimedValue[], intervalStart: number) {
  const end = intervalStart + CYCLE
  const frames = grid.filter((f) => {
    const t = Date.parse(f.time)
    return t >= end - HOUR && t < end
  })
  const hour = latestPricedHour(frames, prices)
  return hour?.end === end ? hour : undefined
}

export function bottleneckCost(day: ConstraintDay) {
  const hours = settlementHours(day.date)
  return { hours, rate: day.thermal / hours }
}

export function latestWindHour(bids: WindBids[], grid: GridFrame[], prices: TimedValue[]) {
  const a = bids.at(-2),
    b = bids.at(-1)
  if (!a || !b || Date.parse(b.time) - Date.parse(a.time) !== HOUR / 2) return
  const start = Date.parse(a.time)
  const end = start + HOUR
  const trade = latestPricedHour(
    grid.filter((g) => Date.parse(g.time) >= start && Date.parse(g.time) < end),
    prices,
  )
  return {
    start,
    end,
    received: a.received + b.received,
    returned: a.returned + b.returned,
    mwh: (a.totalMw + b.totalMw) / 2,
    trade: trade?.end === end ? trade : undefined,
    lastCut: b.totalMw ? b.time : a.totalMw ? a.time : undefined,
  }
}

export const costTypes = [
  'Buying electricity',
  'Power lines and cables',
  'Running costs and unpaid bills',
  'Government schemes',
  'Other supplier costs',
] as const
export const capRows = components as Record<string, number[][]>
export function billBreakdown(region: string) {
  const [before, after] = capRows[region] ?? capRows.GB
  const previous = sum(before),
    next = sum(after)
  return {
    previous,
    next,
    difference: next - previous,
    rows: costTypes.map((name, i) => ({
      name,
      before: before[i],
      after: after[i],
      difference: after[i] - before[i],
    })),
  }
}

export const references = {
  bids: 'https://bmrs.elexon.co.uk/derived-data',
  cashflows:
    'https://bmrs.elexon.co.uk/api-documentation/endpoint/balancing/settlement/indicative/cashflows/all/%7BbidOffer%7D/%7BsettlementDate%7D',
  acceptances:
    'https://bmrs.elexon.co.uk/api-documentation/endpoint/balancing/settlement/acceptance/volumes/all/%7BbidOffer%7D/%7BsettlementDate%7D',
  bidSign:
    'https://assets.elexon.co.uk/wp-content/uploads/sites/11/2017/11/28161134/TOR-October-2017.pdf#page=21',
  flows: 'https://bmrs.elexon.co.uk/generation-by-fuel-type',
  index: 'https://bmrs.elexon.co.uk/balancing',
  trade:
    'https://assets.publishing.service.gov.uk/media/69c10bbccfa346b9d4704a09/next-steps-for-electricity-interconnection.pdf#page=5',
  controls: 'https://www.neso.energy/document/390091/download#page=5',
  thermal: 'https://www.neso.energy/data-portal/constraint-breakdown',
  audit: 'https://www.nao.org.uk/press-releases/delays-to-electricity-grid-upgrades-risk-higher-bills/',
  review: 'https://www.nao.org.uk/reports/upgrading-the-electricity-transmission-network/',
  choice:
    'https://www.gov.uk/government/publications/review-of-electricity-market-arrangements-rema-summer-update-2025/review-of-electricity-market-arrangements-rema-summer-update-2025-accessible-webpage',
  reform:
    'https://www.gov.uk/government/publications/reformed-national-pricing-rnp-delivery-plan/reformed-national-pricing-rnp-delivery-plan-accessible-webpage',
  market: 'https://www.ofgem.gov.uk/blog/wholesale-energy-costs-and-your-bills',
  commons: 'https://commonslibrary.parliament.uk/research-briefings/cbp-10505/',
  bill: 'https://www.ofgem.gov.uk/energy-regulation/domestic-and-non-domestic/energy-pricing-rules/energy-price-cap/energy-price-cap-default-tariff-levels',
  costs: 'https://www.ofgem.gov.uk/sites/default/files/2026-11/default-tariff-cap-level.xlsx',
  level:
    'https://www.ofgem.gov.uk/sites/default/files/2026-11/annex-9-levelisation-allowance-methodology-and-levelised-cap-levels.xlsx',
}
