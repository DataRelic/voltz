import type { WindBids } from '../shared/neso.ts'
import { HOUR, MINUTE } from '../shared/snapshot.ts'
import { settlementMidnight } from '../shared/settlement.ts'
import { tradingDate } from './neso.ts'

const base = 'https://data.elexon.co.uk/bmrs/api/v1/'
const period = HOUR / 2
const day = 24 * HOUR

interface Common {
  startTime: string
  createdDateTime: string
  bmUnit: string
  nationalGridBmUnit: string
}
interface Acceptance extends Common {
  acceptanceId: number
  totalVolumeAccepted: number
}
interface Cashflow extends Common {
  totalCashflow: number
}
interface Registration {
  elexonBmUnit: string | null
  fuelType: string | null
}

type Batch = {
  cash: Map<string, Cashflow>
  volumes: Map<string, Map<number, Acceptance>>
  invalid: boolean
}

// One EBOCF cashflow covers all the BOAV acceptances on a unit in the period.
// Match the calculation timestamp as well as the trading interval. This avoids
// counting a payment per acceptance or pairing records from different revisions.
export function windPayments(
  volumes: Acceptance[],
  cash: Cashflow[],
  wind: Set<string>,
  now: number,
): WindBids[] {
  const batches = new Map<number, Map<number, Batch>>()
  function batch(r: Common) {
    const time = Date.parse(r.startTime)
    const published = Date.parse(r.createdDateTime)
    if (
      !Number.isFinite(time) ||
      time % period ||
      !Number.isFinite(published) ||
      published < time + period ||
      published > now ||
      !r.bmUnit
    )
      return
    const versions = batches.get(time) ?? new Map<number, Batch>()
    batches.set(time, versions)
    const current: Batch = versions.get(published) ?? {
      cash: new Map(),
      volumes: new Map(),
      invalid: false,
    }
    versions.set(published, current)
    return current
  }
  for (const entry of cash) {
    const b = batch(entry)
    if (!b) continue
    const other = b.cash.get(entry.bmUnit)
    if (
      other &&
      (entry.totalCashflow !== other.totalCashflow ||
        entry.nationalGridBmUnit !== other.nationalGridBmUnit)
    )
      b.invalid = true
    b.cash.set(entry.bmUnit, entry)
  }
  for (const entry of volumes) {
    const b = batch(entry)
    if (!b) continue
    const records = b.volumes.get(entry.bmUnit) ?? new Map<number, Acceptance>()
    const other = records.get(entry.acceptanceId)
    if (
      other &&
      (entry.totalVolumeAccepted !== other.totalVolumeAccepted ||
        entry.nationalGridBmUnit !== other.nationalGridBmUnit)
    )
      b.invalid = true
    records.set(entry.acceptanceId, entry)
    b.volumes.set(entry.bmUnit, records)
  }
  const out: WindBids[] = []
  for (const [time, versions] of batches) {
    version: for (const [published, b] of [...versions].sort(([a], [c]) => c - a)) {
      if (b.invalid || !b.cash.size || b.cash.size !== b.volumes.size) continue
      const farms = new Map<string, WindBids['sites'][number]>()
      for (const [unit, bid] of b.cash) {
        const records = b.volumes.get(unit)
        if (!records) continue version
        if (!wind.has(unit)) continue
        if (!Number.isFinite(bid.totalCashflow) || !bid.nationalGridBmUnit) continue version
        let mw = 0
        for (const row of records.values()) {
          if (
            row.nationalGridBmUnit !== bid.nationalGridBmUnit ||
            !Number.isSafeInteger(row.acceptanceId) ||
            !Number.isFinite(row.totalVolumeAccepted) ||
            row.totalVolumeAccepted > 0
          )
            continue version
          mw -= 2 * row.totalVolumeAccepted
        }
        if (!mw) {
          if (bid.totalCashflow) continue version
          continue
        }
        const code = bid.nationalGridBmUnit.replace(/-\d+$/, '')
        const farm = farms.get(code) ?? { code, name: code, mw: 0, received: 0, returned: 0 }
        farm.mw += mw
        farm.received += Math.max(0, bid.totalCashflow)
        farm.returned += Math.max(0, -bid.totalCashflow)
        farms.set(code, farm)
      }
      const sites = [...farms.values()].sort((a, b) => b.mw - a.mw || a.code.localeCompare(b.code))
      out.push({
        time: new Date(time).toISOString(),
        published: new Date(published).toISOString(),
        totalMw: sites.reduce((v, s) => v + s.mw, 0),
        received: sites.reduce((v, s) => v + s.received, 0),
        returned: sites.reduce((v, s) => v + s.returned, 0),
        sites,
      })
      break
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time))
}

async function download(path: string, optional = false): Promise<unknown> {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(15000) })
  if (optional && (response.status === 204 || response.status === 404)) return { data: [] }
  if (!response.ok) throw new Error('Elexon wind bids HTTP ' + response.status)
  return response.json()
}
async function series<T>(path: string, dataset: string, single: boolean) {
  const json = (await download('balancing/settlement/' + path, single)) as {
    metadata?: { datasets?: string[] }
    data?: T[]
  }
  if (!Array.isArray(json?.data) || (json.data.length && !json.metadata?.datasets?.includes(dataset)))
    throw new Error('Unexpected Elexon ' + dataset + ' response')
  return json.data
}

export function windBidLoader() {
  let wind = new Set<string>()
  let verified = 0
  return async (now: Date, prior: WindBids[] = []): Promise<WindBids[]> => {
    // Elexon normally publishes about 18 minutes after the half hour ends.
    const expected = Math.floor((+now - 15 * MINUTE) / period) * period - period
    const date = Date.parse(tradingDate.format(expected))
    const start = settlementMidnight(date - 2 * day)
    const rows = new Map(
      prior
        .filter((r) => Date.parse(r.time) >= start && Date.parse(r.time) + period <= +now)
        .map((r) => [Date.parse(r.time), r]),
    )
    const refresh = +now - verified >= day
    if (refresh) {
      const units = (await download('reference/bmunits/all')) as Registration[]
      if (!Array.isArray(units)) throw new Error('Missing Elexon BM unit register')
      const ids = new Set(
        units.flatMap((u) => (u.fuelType === 'WIND' && u.elexonBmUnit ? [u.elexonBmUnit] : [])),
      )
      if (!ids.size) throw new Error('No registered wind units')
      wind = ids
    }
    const latest = Date.parse(prior.at(-1)?.time ?? '')
    for (let d = date; d >= date - 2 * day; d -= day) {
      const midnight = settlementMidnight(d)
      const end = Math.min(expected + period, settlementMidnight(d + day))
      if (!refresh && latest >= end - period) continue
      const single = !refresh && latest === end - period * 2
      const suffix =
        new Date(d).toISOString().slice(0, 10) + (single ? '/' + (end - midnight) / period : '')
      const [v, c] = await Promise.all([
        series<Acceptance>('acceptance/volumes/all/bid/' + suffix, 'BOAV', single),
        series<Cashflow>('indicative/cashflows/all/bid/' + suffix, 'EBOCF', single),
      ])
      for (const frame of windPayments(v, c, wind, +now)) {
        const t = Date.parse(frame.time)
        if (t >= midnight && t < end && (!rows.has(t) || rows.get(t)!.published < frame.published))
          rows.set(t, frame)
      }
    }
    const result = [...rows.values()].sort((a, b) => a.time.localeCompare(b.time))
    if (!result.length || +now - Date.parse(result.at(-1)!.time) > 2 * HOUR)
      throw new Error('No recent complete wind bid half hour')
    verified = refresh ? +now : verified
    return result
  }
}
