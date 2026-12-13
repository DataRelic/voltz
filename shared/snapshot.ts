import type { GridFrame, MarketData, TimedValue } from './grid.ts'
import type {
  BalancingCostDay,
  BoundaryCostDay,
  ConstraintDay,
  CurtailmentFrame,
  TransferFrame,
  WindBids,
} from './neso.ts'
import type { RegionalFrame, WindFrame, EuropeanPrices, Zone } from './context.ts'

export interface StationPlan {
  time: string
  mw: Record<string, number>
}
export interface Collections extends Record<Zone, EuropeanPrices> {
  plans: StationPlan[]
  grid: GridFrame[]
  market: MarketData
  regions: RegionalFrame[]
  wind: WindFrame[]
  solar: TimedValue[]
  transfers: TransferFrame[]
  curtailment: CurtailmentFrame[]
  windBids: WindBids[]
  balancing: BalancingCostDay[]
  constraints: BoundaryCostDay[]
  network: ConstraintDay[]
}
export type Key = keyof Collections
export interface Feed<T> {
  updated: string
  data: T
}
export interface Snapshot {
  feeds: { [K in Key]?: Feed<Collections[K]> }
  failed: Key[]
}
export const empty: Snapshot = { feeds: {}, failed: [] }
export const MINUTE = 60000
export const HOUR = 60 * MINUTE
export const CYCLE = 5 * MINUTE
export const STALE = 20 * MINUTE
