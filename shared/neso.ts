export interface TransferFrame {
  /** Half-hour settlement interval start in ISO UTC. All values are MW. */
  time: string
  /** Positive from Scotland to England and Wales. */
  scottishTransfer: number
  /** GB National Demand (ND). */
  demand: number
  englandWalesDemand: number
  /** NESO outturn estimates for generation embedded in distribution networks. */
  embeddedWind: number
  embeddedSolar: number
  /** All ten half-hourly GB cable readings, if complete. Positive means into GB. */
  links?: Record<string, number>
}

export interface CurtailmentSite {
  /** Wind farm name derived from NESO's published BM unit names. */
  name: string
  /** BM unit code with any numeric unit suffix removed. */
  code: string
  mw: number
}

export interface CurtailmentFrame {
  /** Start of the observed half-hour settlement interval, in ISO UTC. */
  time: string
  /** Sum of reported wind BOA reductions in MW across all sites. */
  totalMw: number
  /** Up to ten sites ranked by reduction in this interval. */
  sites: CurtailmentSite[]
}

/** Elexon provisional GBP totals. Direction is relative to the wind generator. */
export interface BidPayments {
  received: number
  returned: number
}

export interface WindBids extends BidPayments {
  /** Half-hour start in ISO UTC. Includes periods with no accepted wind bids. */
  time: string
  published: string
  totalMw: number
  sites: (CurtailmentSite & BidPayments)[]
}

export const costLabels = [
  'Energy imbalance',
  'Frequency control',
  'Positive reserve',
  'Constraints',
  'Negative reserve',
  'Other',
] as const
export interface BalancingCostDay {
  /** Signed GBP amounts in costLabels order. */
  components: number[]
  /** GB settlement date in YYYY-MM-DD. */
  date: string
  /** Sum of the six NESO Daily Balancing Costs categories for this day, in GBP. */
  costGbp: number
}

export interface BoundaryCostDay {
  /** GB settlement date in YYYY-MM-DD. */
  date: string
  /** NESO constraint group code, e.g. SCOTEX. */
  boundary: string
  costGbp: number
}

export interface ConstraintDay {
  date: string
  /** Nationwide daily constraint costs in GBP, from the separate breakdown. */
  largestLoss: number
  inertia: number
  voltage: number
  thermal: number
  costGbp: number
}

export interface CostData {
  /** GB Daily Balancing Costs category subtotal for complete settlement days. */
  gbBalancing: BalancingCostDay[]
  /** Daily thermal constraint costs at the boundaries selected by NESO. */
  thermalConstraints: BoundaryCostDay[]
}
