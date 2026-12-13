import type { GridFrame, MarketData, MarketSeries, MarketWarning, TimedValue } from '../shared/grid.ts'

const API_BASE = 'https://data.elexon.co.uk/bmrs/api/v1'
const REQUEST_TIMEOUT_MS = 8_000
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const BACKFILL = 25 * HOUR
const FORECAST_HORIZON = 24 * HOUR
const GRID_INTERVAL = 5 * MINUTE
const SETTLEMENT_INTERVAL = 30 * MINUTE
const GRID_MAX_AGE = 20 * MINUTE

// Elexon BSC NETA IDD, Fuel Type (FT). Each of these has a row even at zero MW.
const FUEL_CODES = [
  'BIOMASS',
  'CCGT',
  'COAL',
  'NPSHYD',
  'NUCLEAR',
  'OCGT',
  'OIL',
  'OTHER',
  'PS',
  'WIND',
]
const LINK_CODES = [
  'INTELEC',
  'INTEW',
  'INTFR',
  'INTGRNL',
  'INTIFA2',
  'INTIRL',
  'INTNED',
  'INTNEM',
  'INTNSL',
  'INTVKL',
]
const REQUIRED_GRID_CODES = [...FUEL_CODES, ...LINK_CODES]

type Row = Record<string, unknown>

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function toIso(time: number): string {
  return new Date(time).toISOString()
}

function readTime(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)) {
    return NaN
  }
  const time = Date.parse(value)
  // Date.parse can roll an invalid calendar date into the following month.
  return Number.isFinite(time) && toIso(time).slice(0, 19) === value.slice(0, 19) ? time : NaN
}

async function fetchRows(path: string, query: Record<string, string>): Promise<unknown[]> {
  const params = new URLSearchParams({ ...query, format: 'json' })
  const response = await fetch(`${API_BASE}${path}?${params}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) {
    void response.body?.cancel().catch(() => {})
    throw new Error(`${path} returned HTTP ${response.status}`)
  }
  const payload: unknown = await response.json()
  if (!isRow(payload) || !Array.isArray(payload.data)) {
    throw new Error(`${path} returned an invalid data envelope`)
  }
  return payload.data
}

export async function fetchGrid(now = new Date(), lookbackMs = BACKFILL): Promise<GridFrame[]> {
  const asOf = now.getTime()
  const cutoff = asOf - lookbackMs
  const rows = await fetchRows('/datasets/FUELINST', {
    publishDateTimeFrom: toIso(cutoff),
    publishDateTimeTo: toIso(asOf),
  })

  // Group by both interval and publication so an incomplete correction cannot
  // silently patch values from a different snapshot.
  const intervals = new Map<number, Map<number, Map<string, number>>>()
  for (const row of rows) {
    if (!isRow(row) || row.dataset !== 'FUELINST') continue
    const time = readTime(row.startTime)
    const publication = readTime(row.publishTime)
    const { fuelType, generation } = row
    if (time % GRID_INTERVAL !== 0 || time < cutoff || time + GRID_INTERVAL > asOf) continue
    if (!Number.isFinite(publication) || publication < time || publication > asOf) continue
    if (
      typeof fuelType !== 'string' ||
      !/^[A-Z][A-Z0-9]{1,15}$/.test(fuelType) ||
      !isNumber(generation)
    )
      continue

    let publications = intervals.get(time)
    if (!publications) {
      publications = new Map()
      intervals.set(time, publications)
    }
    let values = publications.get(publication)
    if (!values) {
      values = new Map()
      publications.set(publication, values)
    }
    const previous = values.get(fuelType)
    values.set(fuelType, previous === undefined || previous === generation ? generation : NaN)
  }

  const frames: GridFrame[] = []
  for (const [time, publications] of [...intervals].sort(([a], [b]) => a - b)) {
    for (const [, values] of [...publications].sort(([a], [b]) => b - a)) {
      if (!REQUIRED_GRID_CODES.every((code) => values.has(code))) continue
      if ([...values.values()].some((value) => !Number.isFinite(value))) continue
      const frame: GridFrame = { time: toIso(time), fuels: {}, links: {} }
      for (const [code, value] of values) {
        const group = code.startsWith('INT') ? frame.links : frame.fuels
        group[code] = value
      }
      frames.push(frame)
      break
    }
  }

  const latest = frames.at(-1)
  if (!latest) throw new Error('FUELINST returned no complete five-minute frames')
  if (asOf - Date.parse(latest.time) > GRID_MAX_AGE) {
    throw new Error(`The newest complete FUELINST frame is stale (${latest.time})`)
  }
  return frames
}

interface SeriesSource {
  path: string
  query: Record<string, string>
  from: number
  to: number
  getValue: (row: Row) => unknown
  timeField?: 'measurementTime'
  maxAge?: number
  hasPublication?: boolean
}

async function fetchSeries(source: SeriesSource, asOf: number): Promise<TimedValue[]> {
  const rows = await fetchRows(source.path, source.query)
  const points = new Map<number, { publication: number; value: number }>()
  for (const row of rows) {
    if (!isRow(row)) continue
    const time = readTime(row[source.timeField ?? 'startTime'])
    if (!Number.isFinite(time) || time < source.from || time > source.to) continue
    const value = source.getValue(row)
    if (!isNumber(value)) continue
    const publication = source.hasPublication ? readTime(row.publishTime) : 0
    if (!Number.isFinite(publication) || publication > asOf) continue

    const previous = points.get(time)
    if (!previous || publication > previous.publication) {
      points.set(time, { publication, value })
    } else if (publication === previous.publication && value !== previous.value) {
      // Conflicting records at the same revision give us no reliable value.
      points.set(time, { publication, value: NaN })
    }
  }

  const series = [...points]
    .filter(([, point]) => Number.isFinite(point.value))
    .sort(([a], [b]) => a - b)
    .map(([time, { value }]) => ({ time: toIso(time), value }))
  const latest = series.at(-1)
  if (!latest) throw new Error('No usable observations in the requested window')
  if (source.maxAge !== undefined && asOf - Date.parse(latest.time) > source.maxAge) {
    throw new Error(`The newest observation is stale (${latest.time})`)
  }
  return series
}

export async function fetchMarket(now = new Date()): Promise<MarketData> {
  const asOf = now.getTime()
  const historyStart = asOf - BACKFILL
  const traceStart = asOf - 10 * MINUTE
  const forecastEnd = asOf + FORECAST_HORIZON
  const historyQuery = { from: toIso(historyStart), to: toIso(asOf) }
  const forecastQuery = { from: toIso(asOf), to: toIso(forecastEnd) }
  const sources: Record<MarketSeries, SeriesSource> = {
    demand: {
      path: '/datasets/INDO',
      query: { publishDateTimeFrom: historyQuery.from, publishDateTimeTo: historyQuery.to },
      from: historyStart,
      to: asOf - SETTLEMENT_INTERVAL,
      getValue: (row) => (row.dataset === 'INDO' ? row.demand : undefined),
      hasPublication: true,
      maxAge: 2 * HOUR,
    },
    price: {
      path: '/datasets/MID',
      query: { ...historyQuery, dataProviders: 'APXMIDP' },
      from: historyStart,
      to: asOf,
      getValue: (row) =>
        row.dataProvider === 'APXMIDP' && isNumber(row.volume) && row.volume > 0
          ? row.price
          : undefined,
      maxAge: 2 * HOUR,
    },
    frequency: {
      path: '/system/frequency',
      query: { from: toIso(traceStart), to: historyQuery.to },
      from: traceStart,
      to: asOf,
      getValue: (row) => row.frequency,
      timeField: 'measurementTime',
      maxAge: 5 * MINUTE,
    },
    demandForecast: {
      path: '/forecast/demand/day-ahead/latest',
      query: forecastQuery,
      from: asOf,
      to: forecastEnd,
      getValue: (row) => (row.boundary === 'N' ? row.nationalDemand : undefined),
      hasPublication: true,
    },
    windForecast: {
      path: '/forecast/generation/wind/latest',
      query: forecastQuery,
      from: asOf,
      to: forecastEnd,
      getValue: (row) => row.generation,
      hasPublication: true,
    },
  }

  async function load(
    series: MarketSeries,
  ): Promise<{ points: TimedValue[]; warning?: MarketWarning }> {
    try {
      return { points: await fetchSeries(sources[series], asOf) }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { points: [], warning: { series, message } }
    }
  }

  const [demand, price, frequency, demandForecast, windForecast] = await Promise.all([
    load('demand'),
    load('price'),
    load('frequency'),
    load('demandForecast'),
    load('windForecast'),
  ])
  return {
    demand: demand.points,
    price: price.points,
    frequency: frequency.points,
    demandForecast: demandForecast.points,
    windForecast: windForecast.points,
    warnings: [demand, price, frequency, demandForecast, windForecast].flatMap(({ warning }) =>
      warning ? [warning] : [],
    ),
  }
}
