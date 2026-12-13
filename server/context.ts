import type {
  EuropeanPrices,
  RegionalFrame,
  WindFrame,
  WindReading,
  Zone,
  Nation,
} from '../shared/context.ts'
import type { TimedValue } from '../shared/grid.ts'
import { regionCodes, weatherSites, windLatitudes, windLongitudes } from '../shared/context.ts'

const HOUR = 3600_000
const stamp = (n: number) => new Date(n).toISOString()
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const ordered = (a: { time: string }, b: { time: string }) => a.time.localeCompare(b.time)
const isRow = (r: unknown): r is Record<string, unknown> =>
  !!r && typeof r === 'object' && !Array.isArray(r)
const validTime = (value: unknown) => (typeof value === 'string' ? Date.parse(value) : NaN)

export class RateLimit extends Error {
  afterMs: number
  constructor(value: string | null) {
    super('Upstream rate limited')
    const after =
      value && !Number.isNaN(Number(value))
        ? Number(value) * 1000
        : Date.parse(value || '') - Date.now()
    this.afterMs = Math.max(60_000, Number.isFinite(after) ? after : 120_000)
  }
}

async function requestJSON(url: string): Promise<unknown> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(18000),
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    if (response.status === 429) throw new RateLimit(response.headers.get('retry-after'))
    throw new Error(new URL(url).hostname + ' HTTP ' + response.status)
  }
  return response.json()
}

const nationIds: Record<string, Nation> = {
  '15': 'England',
  '16': 'Scotland',
  '17': 'Wales',
  '18': 'GB',
}

export async function fetchIntensity(now = new Date()): Promise<RegionalFrame[]> {
  const ts = (offset: number) => stamp(+now + offset * HOUR).slice(0, 13) + ':00Z'
  const result = await requestJSON(
    'https://api.carbonintensity.org.uk/regional/intensity/' + ts(-25) + '/' + ts(26),
  )
  if (!isRow(result) || !Array.isArray(result.data)) throw new Error('Regional data unavailable')
  const rows: RegionalFrame[] = []
  for (const entry of result.data) {
    if (!isRow(entry) || !Array.isArray(entry.regions)) continue
    const t = validTime(entry.from)
    if (!finite(t) || validTime(entry.to) - t !== HOUR / 2) continue
    const nations: RegionalFrame['nations'] = {}
    const districts: RegionalFrame['districts'] = {}
    for (const row of entry.regions) {
      if (
        !isRow(row) ||
        !finite(row.regionid) ||
        !isRow(row.intensity) ||
        !finite(row.intensity.forecast) ||
        !Array.isArray(row.generationmix)
      )
        continue
      const nation = nationIds[row.regionid]
      const district = regionCodes[row.regionid - 1]
      if (!nation && !district) continue
      const mix: Record<string, number> = {}
      for (const fuel of row.generationmix) {
        if (
          isRow(fuel) &&
          typeof fuel.fuel === 'string' &&
          /^[a-z]+$/.test(fuel.fuel) &&
          finite(fuel.perc) &&
          fuel.perc >= 0 &&
          fuel.perc <= 100
        )
          mix[fuel.fuel] = fuel.perc
      }
      const total = Object.values(mix).reduce((a, b) => a + b, 0)
      if (Math.abs(100 - total) >= 1 || row.intensity.forecast < 0) continue
      const value = { intensity: row.intensity.forecast, mix }
      if (nation) nations[nation] = value
      else if (district) districts[district] = value
    }
    if (Object.keys(nations).length) rows.push({ time: stamp(t), nations, districts })
  }
  if (!rows.some((r) => Math.abs(Date.parse(r.time) - +now) <= HOUR))
    throw new Error('No recent regional data')
  return rows.sort(ordered)
}

export async function fetchSolar(now = new Date()): Promise<TimedValue[]> {
  const params = new URLSearchParams({
    start: stamp(+now - 26 * HOUR).slice(0, 19) + 'Z',
    end: stamp(+now).slice(0, 19) + 'Z',
  })
  const result = await requestJSON('https://api.pvlive.uk/pvlive/api/v4/gsp/0?' + params)
  if (!isRow(result) || !Array.isArray(result.meta) || !Array.isArray(result.data))
    throw new Error('PV_Live data unavailable')
  const ti = result.meta.indexOf('datetime_gmt'),
    vi = result.meta.indexOf('generation_mw')
  const points: TimedValue[] = []
  for (const row of result.data) {
    if (!Array.isArray(row)) continue
    const end = validTime(row[ti]),
      value = row[vi]
    // PV_Live stamps the end of each period; our other sources use the start.
    if (finite(end) && end <= +now && finite(value) && value >= 0)
      points.push({ time: stamp(end - HOUR / 2), value })
  }
  if (!points.length) throw new Error('No PV_Live samples')
  return points.sort(ordered)
}

export async function fetchWeather(): Promise<WindFrame[]> {
  const points = [
    ...weatherSites,
    ...windLatitudes.flatMap((lat) => windLongitudes.map((lon) => ({ lat, lon }))),
  ]
  const params = new URLSearchParams({
    longitude: points.map((p) => p.lon).join(','),
    latitude: points.map((p) => p.lat).join(','),
    hourly: 'wind_speed_120m,wind_direction_120m',
    wind_speed_unit: 'mph',
    past_hours: '26',
    forecast_hours: '32',
    timeformat: 'unixtime',
  })
  const raw = await requestJSON('https://api.open-meteo.com/v1/forecast?' + params)
  if (!Array.isArray(raw) || raw.length !== points.length) throw new Error('Incomplete weather grid')
  const series = raw.map((r, i) => {
    if (
      !isRow(r) ||
      !isRow(r.hourly) ||
      !isRow(r.hourly_units) ||
      !['mp/h', 'mph'].includes(String(r.hourly_units.wind_speed_120m)) ||
      !finite(r.latitude) ||
      !finite(r.longitude) ||
      Math.abs(r.latitude - points[i].lat) > 0.5 ||
      Math.abs(r.longitude - points[i].lon) > 0.5
    )
      throw new Error('Invalid weather grid point')
    const { time, wind_speed_120m: speed, wind_direction_120m: direction } = r.hourly
    if (!Array.isArray(time) || !Array.isArray(speed) || !Array.isArray(direction))
      throw new Error('Incomplete weather series')
    return { time, speed, direction }
  })
  const frames: WindFrame[] = []
  series[0].time.forEach((time, i) => {
    if (!finite(time)) return
    const readings: WindReading[] = []
    for (const r of series) {
      const mph = r.speed[i],
        deg = r.direction[i]
      if (r.time[i] !== time || !finite(mph) || mph < 0 || !finite(deg) || deg < 0 || deg > 360) return
      readings.push([mph, deg])
    }
    frames.push({
      time: stamp(time * 1000),
      sites: readings.slice(0, weatherSites.length),
      field: readings.slice(weatherSites.length),
    })
  })
  if (frames.length < 24) throw new Error('Too few complete weather hours')
  return frames.sort(ordered)
}

export async function fetchEuropean(zone: Zone, now = new Date()): Promise<EuropeanPrices> {
  const params = new URLSearchParams({
    bzn: zone,
    start: stamp(+now - 26 * HOUR).slice(0, 10),
    end: stamp(+now + 25 * HOUR).slice(0, 10),
  })
  const result = await requestJSON('https://api.energy-charts.info/v2/price?' + params)
  if (
    !isRow(result) ||
    result.bidding_zone !== zone ||
    !Array.isArray(result.data) ||
    result.unit !== 'EUR / MWh' ||
    !finite(result.interval_minutes) ||
    ![15, 30, 60].includes(result.interval_minutes) ||
    typeof result.license !== 'string' ||
    !result.license.includes('CC BY 4.0')
  )
    throw new Error('Unsupported or unavailable price data for ' + zone)
  const prices: TimedValue[] = []
  for (const entry of result.data) {
    if (!isRow(entry) || !isRow(entry.values)) continue
    const t = validTime(entry.timestamp),
      value = entry.values.day_ahead_price
    if (finite(t) && finite(value) && t >= +now - 27 * HOUR) prices.push({ time: stamp(t), value })
  }
  if (!prices.some((r) => Math.abs(Date.parse(r.time) - +now) < HOUR))
    throw new Error('No current price for ' + zone)
  return {
    zone,
    interval: result.interval_minutes,
    prices: prices.sort(ordered),
    licence: result.license,
  }
}
