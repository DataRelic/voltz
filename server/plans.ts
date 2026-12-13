import { HOUR, type StationPlan } from '../shared/snapshot.ts'
import { units } from '../shared/units.ts'
import { tradingDate } from './neso.ts'
import { settlementMidnight } from '../shared/settlement.ts'

const PERIOD = HOUR / 2
const allUnits = new Set(Object.values(units).flat())

export function settlementAt(start: number) {
  const settlementDate = tradingDate.format(start)
  const day = Date.parse(settlementDate + 'T00:00:00Z')
  const settlementPeriod = 1 + Math.floor((start - settlementMidnight(day)) / PERIOD)
  return { settlementDate, settlementPeriod }
}

interface Segment {
  start: number
  end: number
  from: number
  to: number
}
function average(rows: Segment[] | undefined, start: number) {
  if (!rows) return
  let cursor = start,
    mw = 0
  for (const row of rows.sort((a, b) => a.start - b.start)) {
    if (row.start !== cursor || row.end <= cursor || row.end > start + PERIOD) return
    mw += ((row.from + row.to) / 2) * ((row.end - row.start) / PERIOD)
    cursor = row.end
  }
  if (cursor === start + PERIOD) return mw
}

// A Final Physical Notification is a piecewise-linear plan before any
// subsequent balancing instructions. Only sum intact 30-minute traces.
export function parsePlans(data: unknown[], start: number): StationPlan {
  const { settlementDate, settlementPeriod } = settlementAt(start)
  const segments = new Map<string, Segment[]>()
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    const id = row.nationalGridBmUnit
    if (
      row.dataset !== 'PN' ||
      typeof id !== 'string' ||
      !allUnits.has(id) ||
      row.settlementDate !== settlementDate ||
      row.settlementPeriod !== settlementPeriod ||
      typeof row.timeFrom !== 'string' ||
      typeof row.timeTo !== 'string' ||
      typeof row.levelFrom !== 'number' ||
      typeof row.levelTo !== 'number'
    )
      continue
    const segment = {
      start: Date.parse(row.timeFrom),
      end: Date.parse(row.timeTo),
      from: row.levelFrom,
      to: row.levelTo,
    }
    if (!Object.values(segment).every(Number.isFinite)) continue
    const rows = segments.get(id) ?? []
    rows.push(segment)
    segments.set(id, rows)
  }
  const mw: Record<string, number> = {}
  for (const [site, ids] of Object.entries(units)) {
    const plan = ids.map((id) => average(segments.get(id), start))
    if (plan.every((p) => p !== undefined))
      mw[site] = Math.round(plan.reduce((a, b) => a + b, 0) * 10) / 10
  }
  return { time: new Date(start).toISOString(), mw }
}

async function get(start: number) {
  const { settlementDate, settlementPeriod } = settlementAt(start)
  const p = new URLSearchParams({
    dataset: 'PN',
    settlementDate,
    settlementPeriod: String(settlementPeriod),
    format: 'json',
  })
  const result = await fetch('https://data.elexon.co.uk/bmrs/api/v1/balancing/physical/all?' + p, {
    signal: AbortSignal.timeout(12_000),
  })
  if (!result.ok) throw new Error('Station plans HTTP ' + result.status)
  const { data } = await result.json()
  if (!Array.isArray(data)) throw new Error('No PN data')
  const plan = parsePlans(data, start)
  if (!Object.keys(plan.mw).length) throw new Error('No complete station plans')
  return plan
}
export async function fetchPlans(date: Date, prior: StationPlan[] = []): Promise<StationPlan[]> {
  const current = Math.floor(+date / PERIOD) * PERIOD
  const frames = prior.filter((p) => Date.parse(p.time) > current - 26 * HOUR)
  // The next period is already past gate closure. Prime it before the wall
  // clock changes, so switching period needs no synchronous upstream read.
  for (const start of [current, current - PERIOD, current + PERIOD]) {
    if (frames.some((p) => Date.parse(p.time) === start)) continue
    frames.push(await get(start))
  }
  return frames.sort((a, b) => a.time.localeCompare(b.time))
}
