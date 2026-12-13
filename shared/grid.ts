export interface GridFrame {
  /** Start of the observed five-minute interval, in ISO UTC. */
  time: string
  /** Average MW by Elexon generation code. Pumping is negative PS. */
  fuels: Record<string, number>
  /** Average MW by Elexon INT code. Imports into GB are positive. */
  links: Record<string, number>
}

export interface TimedValue {
  /** Interval start or measurement time, in ISO UTC. */
  time: string
  value: number
}

export type MarketSeries = 'demand' | 'price' | 'frequency' | 'demandForecast' | 'windForecast'

export interface MarketWarning {
  series: MarketSeries
  message: string
}

export interface MarketData {
  /** INDO observed national demand, half-hour average MW. */
  demand: TimedValue[]
  /** APXMIDP short-term wholesale index, GBP/MWh per settlement period. */
  price: TimedValue[]
  /** Recent GB system frequency measurements, Hz. */
  frequency: TimedValue[]
  /** NDF national demand forecast, half-hour average MW. */
  demandForecast: TimedValue[]
  /** WINDFOR GB wind generation forecast, MW, published at hourly resolution. */
  windForecast: TimedValue[]
  /** Series unavailable in this fetch. An empty series has a warning. */
  warnings: MarketWarning[]
}
