import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { homedir } from 'node:os'
import type { Collections, Feed, Key, Snapshot } from '../shared/snapshot.ts'
import type { GridFrame, MarketData, MarketSeries } from '../shared/grid.ts'
import { HOUR, MINUTE } from '../shared/snapshot.ts'
import { cables } from '../shared/power.ts'
import { euroZones, weatherSites, windLatitudes, windLongitudes } from '../shared/context.ts'
import { fetchIntensity, fetchEuropean, fetchSolar, fetchWeather, RateLimit } from './context.ts'
import { fetchPlans } from './plans.ts'
import { windBidLoader } from './bids.ts'
import { fetchGrid, fetchMarket } from './grid.ts'
import {
  fetchBalancingCosts,
  fetchCurtailment,
  fetchThermalConstraintCosts,
  fetchNetworkCosts,
  fetchTransfers,
} from './neso.ts'

type Read<T> = (at: Date, prior?: T) => Promise<T>
const day = 24 * HOUR
const zero = (date: Date) => +date - (+date % day)
// One Open-Meteo request covers 70 fixed points. Even during an outage, two
// instances making at most two attempts per hour account for 6,720 calls/day.
export const weatherInterval = HOUR
export const weatherRetryFloor = 30 * MINUTE

async function save(file: string, value: string) {
  await writeFile(file + '.tmp', value, { mode: 0o600 })
  await rename(file + '.tmp', file)
}

// Keep a single server-side deadline, independent of the last successful
// readings. A restart during an outage must not start a fresh burst of retries.
async function weatherWait(file: string) {
  try {
    const until = Number(await readFile(file, 'utf8'))
    if (Number.isSafeInteger(until) && until > 0) return Math.max(0, until - Date.now())
    console.warn('Ignoring an invalid weather retry deadline')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      console.warn('Could not read the weather retry deadline')
  }
  return 0
}

async function reserveWeather(file: string, delay: number) {
  try {
    await save(file, String(Date.now() + Math.ceil(delay)))
  } catch (error) {
    console.warn('Could not save weather retry deadline', (error as NodeJS.ErrnoException).code)
  }
}

export function mergeFrames(prior: GridFrame[], next: GridFrame[], now: number): GridFrame[] {
  const history = new Map<string, GridFrame>()
  for (const frame of [...prior, ...next]) {
    const t = Date.parse(frame.time)
    if (t >= now - 25 * HOUR && t <= now) history.set(frame.time, frame)
  }
  return [...history.values()].sort((a, b) => a.time.localeCompare(b.time))
}

export function mergeMarket(prior: MarketData | undefined, next: MarketData): MarketData {
  const keys: MarketSeries[] = ['demand', 'price', 'frequency', 'demandForecast', 'windForecast']
  if (keys.every((k) => !next[k].length)) throw new Error('All market series unavailable')
  const merged = { ...next }
  if (prior) for (const key of keys) if (!next[key].length) merged[key] = prior[key]
  return merged
}

// Initial read covers the full scrubber. Refresh with overlap for revised data.
export function gridLoader(): Read<GridFrame[]> {
  let full = 0
  return async (date, prior = []) => {
    const latest = Date.parse(prior.at(-1)?.time ?? '')
    const wide = +date - full > 2 * HOUR || prior.length < 250 || !(+date - latest < 20 * MINUTE)
    const result = await fetchGrid(date, wide ? 25 * HOUR : 40 * MINUTE)
    if (wide) full = +date
    return mergeFrames(prior, result, +date)
  }
}

export function cacheRoot() {
  return (
    process.env.VOLTZ_DATA_DIR ||
    path.join(process.env.XDG_STATE_HOME || path.join(homedir(), '.local/state'), 'voltz', 'local')
  )
}

type Refresh = { interval: number; offset?: number; dailyAt?: number }
export function nextDelay(now: Date, updated: string | undefined, refresh: Refresh) {
  if (!updated) return 0
  const time = Date.parse(updated)
  if (!Number.isFinite(time) || time > +now) return 0
  let due = time + refresh.interval
  if (refresh.dailyAt !== undefined) {
    const today = zero(now) + refresh.dailyAt
    if (time < today && today <= +now) return 0
    due = Math.min(due, today > +now ? today : today + day)
  }
  return Math.max(0, due - +now)
}

// Only bootstrap from a compatible snapshot. A broken or obsolete file
// should trigger a fresh fetch, never prevent the service from starting.
export function validCache<K extends Key>(key: K, value: unknown): value is Feed<Collections[K]> {
  if (!value || typeof value !== 'object' || !('updated' in value) || !('data' in value)) return false
  if (
    typeof value.updated !== 'string' ||
    !Number.isFinite(Date.parse(value.updated)) ||
    Date.parse(value.updated) > Date.now() + MINUTE
  )
    return false
  const data = value.data
  const fields = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === 'object' && !Array.isArray(v)
  const timed = (row: unknown) =>
    fields(row) && typeof row.time === 'string' && Number.isFinite(Date.parse(row.time))
  const series = (s: unknown) =>
    Array.isArray(s) && s.every((p) => timed(p) && Number.isFinite(p.value))
  if (key === 'market')
    return (
      fields(data) &&
      Array.isArray(data.warnings) &&
      ['price', 'demand', 'frequency', 'demandForecast', 'windForecast'].every((k) => series(data[k]))
    )
  if (euroZones.some((zone) => zone === key))
    return (
      fields(data) &&
      data.zone === key &&
      series(data.prices) &&
      typeof data.licence === 'string' &&
      data.licence.includes('CC BY 4.0')
    )
  if (!Array.isArray(data) || (!data.length && key !== 'curtailment')) return false
  if (key === 'grid')
    return data.every(
      (r, i) =>
        timed(r) &&
        fields(r.fuels) &&
        Number.isFinite(r.fuels.WIND) &&
        Object.values(r.fuels).every(Number.isFinite) &&
        fields(r.links) &&
        cables.every((c) => Number.isFinite(r.links[c.id])) &&
        (!i || r.time > data[i - 1].time),
    )
  if (key === 'solar') return series(data)
  if (key === 'regions') return data.every((r) => timed(r) && fields(r.nations) && fields(r.districts))
  if (key === 'wind')
    return data.every(
      (r) =>
        timed(r) &&
        r.sites?.length === weatherSites.length &&
        r.field?.length === windLatitudes.length * windLongitudes.length,
    )
  if (key === 'plans') return data.every((r) => timed(r) && fields(r.mw))
  if (key === 'transfers')
    return data.every(
      (r) =>
        timed(r) &&
        Number.isFinite(r.scottishTransfer) &&
        (r.links === undefined ||
          (fields(r.links) && cables.every((c) => Number.isFinite(r.links[c.id])))),
    )
  if (key === 'curtailment')
    return data.every((r) => timed(r) && Array.isArray(r.sites) && Number.isFinite(r.totalMw))
  if (key === 'windBids') {
    const paid = (r: Record<string, unknown>) =>
      [r.received, r.returned].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)
    return data.every(
      (r, i) =>
        timed(r) &&
        paid(r) &&
        Number.isFinite(Date.parse(r.published)) &&
        Number.isFinite(r.totalMw) &&
        r.totalMw >= 0 &&
        (!i || r.time > data[i - 1].time) &&
        Array.isArray(r.sites) &&
        r.sites.every(
          (s: unknown) => fields(s) && paid(s) && typeof s.code === 'string' && Number.isFinite(s.mw),
        ),
    )
  }
  return data.every((r) => r && Number.isFinite(Date.parse(r.date)) && Number.isFinite(r.costGbp))
}

export class Feeds {
  snapshot: Snapshot = { feeds: {}, failed: [] }
  dir: string
  timers = new Set<ReturnType<typeof setTimeout>>()
  private stopped = false
  private europeAvailable = 0

  constructor(dir = cacheRoot()) {
    this.dir = dir
  }

  private schedule(run: () => void, delay: number) {
    if (this.stopped) return
    // A long Retry-After must not overflow Node's timer and retry immediately.
    const step = Math.min(delay, day)
    const handle = setTimeout(() => {
      this.timers.delete(handle)
      if (delay > step) this.schedule(run, delay - step)
      else run()
    }, step)
    handle.unref()
    this.timers.add(handle)
  }
  stop() {
    this.stopped = true
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
  }

  private set<K extends Key>(key: K, value: Feed<Collections[K]>) {
    this.snapshot = {
      feeds: { ...this.snapshot.feeds, [key]: value },
      failed: this.snapshot.failed.filter((k) => k !== key),
    }
  }

  private markFailed(key: Key) {
    if (!this.snapshot.failed.includes(key))
      this.snapshot = { ...this.snapshot, failed: [...this.snapshot.failed, key] }
  }

  async connect<K extends Key>(key: K, load: Read<Collections[K]>, refresh: Refresh): Promise<void> {
    const version = ['regions', 'balancing', 'transfers'].includes(key) ? 'v2' : 'v1'
    const file = path.join(this.dir, version + '-' + key + '.json')
    try {
      const cached: unknown = JSON.parse(await readFile(file, 'utf8'))
      if (validCache(key, cached)) this.set(key, cached)
      else console.warn('Ignoring incompatible cache for', key)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        console.warn('Ignoring unreadable cache for', key)
    }
    const europe = euroZones.some((zone) => zone === key)
    const weatherDeadline = key === 'wind' ? path.join(this.dir, 'wind-next-attempt') : undefined
    let failures = 0
    const run = async () => {
      if (this.stopped) return
      if (weatherDeadline) {
        await reserveWeather(weatherDeadline, weatherRetryFloor)
        if (this.stopped) return
      }
      if (europe) {
        // One queue for all price zones, including retries. The public price
        // endpoint has a shared per-IP quota of two requests per minute.
        const wait = this.europeAvailable - Date.now()
        if (wait > 0) {
          this.schedule(run, wait)
          return
        }
        this.europeAvailable = Date.now() + 36_000
      }
      try {
        const data = await load(new Date(), this.snapshot.feeds[key]?.data)
        const entry = { data, updated: new Date().toISOString() }
        this.set(key, entry)
        if (failures || !(await fileExists(file))) console.info('Received', key, 'at', entry.updated)
        failures = 0
        try {
          await save(file, JSON.stringify(entry))
        } catch (e) {
          console.error('Cache write failed for', key, (e as NodeJS.ErrnoException).code)
        }
        this.schedule(run, nextDelay(new Date(), entry.updated, refresh))
      } catch (error) {
        failures++
        let delay = Math.min(refresh.interval, 30_000 * 2 ** Math.min(failures - 1, 8))
        if (error instanceof RateLimit) {
          delay = Math.max(delay, error.afterMs)
          if (europe) this.europeAvailable = Date.now() + delay
        }
        if (weatherDeadline) {
          delay = Math.max(weatherRetryFloor, delay)
          await reserveWeather(weatherDeadline, delay)
        }
        this.markFailed(key)
        console.warn(
          'Feed unavailable',
          key,
          error instanceof Error ? error.message : 'Unknown error',
          'retry in',
          Math.round(delay / 1000),
          'seconds',
        )
        this.schedule(run, delay)
      }
    }
    const wait = weatherDeadline ? await weatherWait(weatherDeadline) : 0
    const delay = nextDelay(new Date(), this.snapshot.feeds[key]?.updated, refresh)
    // A restart while a due weather refresh is blocked by its retry deadline
    // must keep showing "Retrying". A normal fresh cache has its own delay.
    if (wait > 0 && delay === 0) this.markFailed(key)
    this.schedule(run, Math.max(refresh.offset ?? 0, delay, wait))
  }

  async start() {
    await mkdir(this.dir, { recursive: true })
    await Promise.all([
      this.connect('grid', gridLoader(), { interval: 90_000 }),
      this.connect('plans', fetchPlans, { interval: 10 * MINUTE, offset: 1900 }),
      this.connect('market', async (now, prior) => mergeMarket(prior, await fetchMarket(now)), {
        interval: 2 * MINUTE,
      }),
      this.connect('solar', fetchSolar, { interval: 10 * MINUTE }),
      this.connect('regions', fetchIntensity, { interval: 12 * MINUTE }),
      this.connect('wind', fetchWeather, { interval: weatherInterval }),
      this.connect('transfers', fetchTransfers, {
        interval: 6 * HOUR,
        dailyAt: 8 * HOUR + 36 * MINUTE,
      }),
      this.connect('curtailment', fetchCurtailment, {
        interval: 12 * HOUR,
        dailyAt: 8 * HOUR + 40 * MINUTE,
        offset: 1400,
      }),
      this.connect('windBids', windBidLoader(), { interval: 5 * MINUTE, offset: 3300 }),
      this.connect('balancing', fetchBalancingCosts, { interval: 12 * HOUR, offset: 700 }),
      this.connect('network', fetchNetworkCosts, { interval: 12 * HOUR, offset: 2700 }),
      this.connect('constraints', fetchThermalConstraintCosts, { interval: 12 * HOUR, offset: 1000 }),
      ...euroZones.map((zone, i) =>
        this.connect(zone, (now) => fetchEuropean(zone, now), {
          interval: 6 * HOUR,
          offset: i * 36_500,
        }),
      ),
    ])
  }
}
async function fileExists(file: string) {
  return access(file).then(
    () => true,
    () => false,
  )
}
