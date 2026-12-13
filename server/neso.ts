import { parse } from 'csv-parse/sync'
import type {
  BalancingCostDay,
  BoundaryCostDay,
  ConstraintDay,
  CostData,
  CurtailmentFrame,
  CurtailmentSite,
  TransferFrame,
} from '../shared/neso.ts'

const API = 'https://api.neso.energy'
const HALF_HOUR = 1_800_000
const DAY = 86_400_000
const RECENT_DAYS = 3
const COST_DAYS = 30
const MAX_SITES = 10
const TRANSFER_URL = `${API}/dataset/7a12172a-939c-404c-b581-a6128b74f588/resource/177f6fa4-ae49-4182-81ea-0c6b35f26ca6/download/demanddataupdate.csv`

export const tradingDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const offsetAtMidnight = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  timeZoneName: 'shortOffset',
})

type CsvRow = Record<string, string | undefined>
interface DatedRow {
  day: number
  row: CsvRow
}

interface Resource {
  year: number
  url: string
}

interface AnnualSource {
  packageName: string
  yearInTitle: RegExp
  yearInFilename: RegExp
  fallback: Resource[]
}

const WIND: AnnualSource = {
  packageName: 'wind-bmu-boa-volumes',
  yearInTitle: /^Wind BOA Volumes (\d{4})\/\d{2}$/i,
  yearInFilename: /^boa_data_(\d{4})_\d{2}\.csv$/i,
  fallback: [
    {
      year: 2026,
      url: `${API}/dataset/102638b9-6214-4db6-9115-86b5e879d1ce/resource/45598dcd-ea9c-4911-95f2-7946c5f3b034/download/boa_data_2026_27.csv`,
    },
    {
      year: 2025,
      url: `${API}/dataset/102638b9-6214-4db6-9115-86b5e879d1ce/resource/7bf83942-3590-4fe5-9980-49a9546e30a9/download/boa_data_2025_26.csv`,
    },
  ],
}

const BALANCING: AnnualSource = {
  packageName: 'daily-balancing-costs-balancing-services-use-of-system',
  yearInTitle: /^Daily Balancing Costs (\d{4})-\d{4}$/i,
  yearInFilename: /^q1_cost_fy(\d{2})\d{2}\.csv$/i,
  fallback: [
    {
      year: 2026,
      url: `${API}/dataset/d13d78fc-60d9-4f4d-87b6-e25a20f669c0/resource/1d040751-f77f-4641-9130-d49f8cbfe54f/download/q1_cost_fy2627.csv`,
    },
    {
      year: 2025,
      url: `${API}/dataset/d13d78fc-60d9-4f4d-87b6-e25a20f669c0/resource/46183ba7-48df-4318-9b4b-06828348d46e/download/q1_cost_fy2526.csv`,
    },
  ],
}

const THERMAL: AnnualSource = {
  packageName: 'thermal-constraint-costs',
  yearInTitle: /^Thermal Constraint Costs Data (\d{2})-\d{2}$/i,
  yearInFilename: /^outturn-system-costs-(\d{4})-\d{4}\.csv$/i,
  fallback: [
    {
      year: 2026,
      url: `${API}/dataset/f0055054-c55c-4068-a01c-61da4334e58f/resource/c730b788-4328-43dc-9f84-27fd3adeda59/download/outturn-system-costs-2026-2027.csv`,
    },
    {
      year: 2025,
      url: `${API}/dataset/f0055054-c55c-4068-a01c-61da4334e58f/resource/407f3e9d-5c38-4a64-98f5-923dc4d64fb2/download/outturn-system-costs-2025-2026.csv`,
    },
  ],
}

const BREAKDOWN: AnnualSource = {
  packageName: 'constraint-breakdown',
  yearInTitle: /^Constraint Breakdown (\d{4})-\d{4}$/i,
  yearInFilename: /^constraint-breakdown-(\d{4})-\d{4}\.csv$/i,
  fallback: [
    {
      year: 2026,
      url:
        API +
        '/dataset/fb56b46e-cef3-4eb8-9294-0ca19769b7eb/resource/4136a8e2-07c5-4784-8096-28999447a16e/download/constraint-breakdown-2026-2027.csv',
    },
    {
      year: 2025,
      url:
        API +
        '/dataset/fb56b46e-cef3-4eb8-9294-0ca19769b7eb/resource/6afe1c2b-6d70-4e76-8e74-0952b0a2beab/download/constraint-breakdown-2025-2026.csv',
    },
  ],
}
const BREAKDOWN_COLUMNS = [
  'Reducing largest loss cost',
  'Increasing system inertia cost',
  'Voltage constraints cost',
  'Thermal constraints cost',
]
const COST_COLUMNS = [
  'Energy Imbalance',
  'Frequency Control',
  'Positive Reserve',
  'Constraints',
  'Negative Reserve',
  'Other',
]

function dateText(day: number): string {
  return new Date(day).toISOString().slice(0, 10)
}

function dayNumber(text: string | undefined): number {
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text ?? '')
  const iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : (text ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN
  const day = Date.parse(`${iso}T00:00:00Z`)
  return Number.isFinite(day) && dateText(day) === iso ? day : NaN
}

export function settlementMidnight(day: number): number {
  // British clock changes happen after local midnight. At 00:00 UTC on each
  // date, the offset is still the one that applied when that settlement day began.
  const zone = offsetAtMidnight.formatToParts(day).find((part) => part.type === 'timeZoneName')?.value
  return day - (zone === 'GMT+1' ? 3_600_000 : 0)
}

function settlementPeriods(day: number): number {
  return (settlementMidnight(day + DAY) - settlementMidnight(day)) / HALF_HOUR
}

function settlementTime(day: number, period: number): number {
  if (!Number.isInteger(period) || period < 1 || period > settlementPeriods(day)) return NaN
  return settlementMidnight(day) + (period - 1) * HALF_HOUR
}

function readNumber(value: string | undefined): number {
  if (!value || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return NaN
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : NaN
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

async function request(url: string, accept: string, timeout: number): Promise<Response> {
  const response = await fetch(url, {
    headers: { Accept: accept },
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    throw new Error(`NESO returned HTTP ${response.status} for ${new URL(url).pathname}`)
  }
  return response
}

async function csvRows(
  url: string,
  columns: readonly (string | readonly string[])[],
): Promise<CsvRow[]> {
  const response = await request(url, 'text/csv', 30_000)
  const csv = await response.text()
  let checkedHeader = false
  const rows = parse<CsvRow>(csv, {
    bom: true,
    columns(header: string[]) {
      for (const column of columns) {
        const acceptedNames = typeof column === 'string' ? [column] : column
        if (!acceptedNames.some((name) => header.includes(name))) {
          throw new Error(`NESO CSV is missing column ${acceptedNames.join(' / ')}`)
        }
      }
      checkedHeader = true
      return header
    },
    trim: true,
    skip_empty_lines: true,
  })
  if (!checkedHeader) throw new Error('NESO CSV has no header')
  return rows
}

async function annualResources(source: AnnualSource, today: number): Promise<Resource[]> {
  const resources = new Map(source.fallback.map((resource) => [resource.year, resource]))
  try {
    const response = await request(
      `${API}/api/3/action/package_show?id=${source.packageName}`,
      'application/json',
      8_000,
    )
    const payload = object(await response.json())
    const listed = object(payload?.result)?.resources
    if (payload?.success === true && Array.isArray(listed)) {
      for (const item of listed) {
        const resource = object(item)
        const url = resource?.url
        if (typeof url !== 'string' || !url.startsWith(`${API}/dataset/`)) continue
        const filename = new URL(url).pathname.split('/').at(-1) ?? ''
        if (!/\.csv$/i.test(filename)) continue
        const title = typeof resource?.name === 'string' ? resource.name.trim() : ''
        const year = source.yearInTitle.exec(title)?.[1] ?? source.yearInFilename.exec(filename)?.[1]
        if (!year) continue
        const firstYear = year.length === 2 ? 2000 + Number(year) : Number(year)
        resources.set(firstYear, { year: firstYear, url })
      }
    }
  } catch {
    // The pinned resources still update when CKAN's metadata service is unavailable.
  }
  return [...resources.values()]
    .filter((resource) => Date.UTC(resource.year, 3, 1) <= today)
    .sort((a, b) => b.year - a.year)
}

function dateRows(rows: CsvRow[], dateColumn: string, today: number): DatedRow[] {
  const dates = new Map<string, number>()
  const result: DatedRow[] = []
  for (const row of rows) {
    const date = row[dateColumn]
    if (!date) continue
    let day = dates.get(date)
    if (day === undefined) {
      day = dayNumber(date)
      dates.set(date, day)
    }
    if (day <= today) result.push({ day, row })
  }
  return result
}

function newestDay(rows: DatedRow[]): number {
  let latest = -Infinity
  for (const { day } of rows) latest = Math.max(latest, day)
  return latest
}

async function annualRows(
  source: AnnualSource,
  dateColumn: string,
  columns: readonly (string | readonly string[])[],
  today: number,
  days: number,
): Promise<DatedRow[]> {
  const [current, previous] = await annualResources(source, today)
  if (!current) throw new Error(`NESO has no published CSV for ${source.packageName}`)

  const rows = dateRows(await csvRows(current.url, [dateColumn, ...columns]), dateColumn, today)
  const cutoff = newestDay(rows) - (days - 1) * DAY
  if (previous && cutoff < Date.UTC(current.year, 3, 1)) {
    const previousRows = await csvRows(previous.url, [dateColumn, ...columns])
    return dateRows(previousRows, dateColumn, today).concat(rows)
  }
  return rows
}

// Match NESO's column names to the cable IDs used by the live Elexon map.
// Each value here is the average for one settlement period, not a live sample.
export const transferCodes: Record<string, string> = {
  IFA_FLOW: 'INTFR',
  IFA2_FLOW: 'INTIFA2',
  BRITNED_FLOW: 'INTNED',
  MOYLE_FLOW: 'INTIRL',
  EAST_WEST_FLOW: 'INTEW',
  NEMO_FLOW: 'INTNEM',
  NSL_FLOW: 'INTNSL',
  ELECLINK_FLOW: 'INTELEC',
  VIKING_FLOW: 'INTVKL',
  GREENLINK_FLOW: 'INTGRNL',
}

function halfHourLinks(row: CsvRow) {
  const links: Record<string, number> = {}
  for (const [field, id] of Object.entries(transferCodes)) {
    const flow = readNumber(row[field])
    if (!Number.isFinite(flow)) return
    links[id] = flow
  }
  return links
}

export async function fetchTransfers(now = new Date()): Promise<TransferFrame[]> {
  const today = dayNumber(tradingDate.format(now))
  const rows = await csvRows(TRANSFER_URL, [
    'SETTLEMENT_DATE',
    'SETTLEMENT_PERIOD',
    'FORECAST_ACTUAL_INDICATOR',
    'ND',
    'ENGLAND_WALES_DEMAND',
    'EMBEDDED_WIND_GENERATION',
    'EMBEDDED_SOLAR_GENERATION',
    'SCOTTISH_TRANSFER',
  ])
  const frames = new Map<string, TransferFrame>()
  let latest = -Infinity
  for (const { day, row } of dateRows(rows, 'SETTLEMENT_DATE', today)) {
    if (row.FORECAST_ACTUAL_INDICATOR !== 'A') continue
    const start = settlementTime(day, readNumber(row.SETTLEMENT_PERIOD))
    if (!Number.isFinite(start) || start + HALF_HOUR > now.getTime()) continue
    const scottishTransfer = readNumber(row.SCOTTISH_TRANSFER)
    const demand = readNumber(row.ND)
    const englandWalesDemand = readNumber(row.ENGLAND_WALES_DEMAND)
    const embeddedWind = readNumber(row.EMBEDDED_WIND_GENERATION)
    const embeddedSolar = readNumber(row.EMBEDDED_SOLAR_GENERATION)
    if (
      ![scottishTransfer, demand, englandWalesDemand, embeddedWind, embeddedSolar].every(
        Number.isFinite,
      )
    )
      continue

    const time = new Date(start).toISOString()
    const links = halfHourLinks(row)
    frames.set(time, {
      time,
      ...(links && { links }),
      scottishTransfer,
      demand,
      englandWalesDemand,
      embeddedWind,
      embeddedSolar,
    })
    latest = Math.max(latest, day)
  }
  if (!frames.size) throw new Error('NESO Demand Data Update has no complete actuals')
  const firstTime = new Date(settlementMidnight(latest - (RECENT_DAYS - 1) * DAY)).toISOString()
  return [...frames.values()]
    .filter((frame) => frame.time >= firstTime)
    .sort((a, b) => a.time.localeCompare(b.time))
}

function windFarm(code: string, name: string): Omit<CurtailmentSite, 'mw'> {
  const unit = /^(.*)-(\d+)$/.exec(code)
  if (!unit) return { code, name: name || code }

  const farmCode = unit[1]
  if (!name || name === code) return { code: farmCode, name: farmCode }
  // Common publisher labels include "Seagreen 3", "East Anglia One Part 1",
  // and "Hornsea B2". Keep descriptive qualifiers such as "Phase 3".
  const suffix = new RegExp(`(?: +(?:Part +)?|(?<= [A-Z]))${unit[2]}$`, 'i')
  const farmName = /\bPhase \d+$/i.test(name) ? name : name.replace(suffix, '')
  return { code: farmCode, name: farmName }
}

export async function fetchCurtailment(now = new Date()): Promise<CurtailmentFrame[]> {
  const rows = await annualRows(
    WIND,
    'Date',
    ['Settlement_Period', 'Generator_Name', 'Generator_Full_Name', 'BOA_Volume'],
    dayNumber(tradingDate.format(now)),
    RECENT_DAYS,
  )
  const cutoff = newestDay(rows) - (RECENT_DAYS - 1) * DAY
  const farms = new Map<string, Omit<CurtailmentSite, 'mw'>>()
  const names = new Map<string, string>()
  const sitesByTime = new Map<number, Map<string, number>>()
  for (const { day, row } of rows) {
    const code = row.Generator_Name
    if (!code) continue
    let farm = farms.get(code)
    if (!farm || (farm.name === farm.code && row.Generator_Full_Name)) {
      farm = windFarm(code, row.Generator_Full_Name || '')
      farms.set(code, farm)
      const existing = names.get(farm.code)
      if (
        !existing ||
        existing === farm.code ||
        (farm.name !== farm.code && farm.name.length < existing.length)
      ) {
        names.set(farm.code, farm.name)
      }
    }

    if (day < cutoff) continue
    const start = settlementTime(day, readNumber(row.Settlement_Period))
    const volume = readNumber(row.BOA_Volume)
    if (!Number.isFinite(start) || start + HALF_HOUR > now.getTime() || !(volume < 0)) continue
    let sites = sitesByTime.get(start)
    if (!sites) {
      sites = new Map()
      sitesByTime.set(start, sites)
    }
    sites.set(farm.code, (sites.get(farm.code) ?? 0) - volume)
  }

  return [...sitesByTime]
    .sort(([a], [b]) => a - b)
    .map(([time, sites]) => ({
      time: new Date(time).toISOString(),
      totalMw: Number([...sites.values()].reduce((total, mw) => total + mw, 0).toFixed(6)),
      sites: [...sites]
        .map(([code, mw]) => ({ code, name: names.get(code) ?? code, mw: Number(mw.toFixed(6)) }))
        .sort((a, b) => b.mw - a.mw || a.code.localeCompare(b.code))
        .slice(0, MAX_SITES),
    }))
}

export async function fetchBalancingCosts(now = new Date()): Promise<BalancingCostDay[]> {
  const rows = await annualRows(
    BALANCING,
    'SETT_DATE',
    ['SETT_PERIOD', ...COST_COLUMNS],
    dayNumber(tradingDate.format(now)),
    COST_DAYS,
  )
  const cutoff = newestDay(rows) - (COST_DAYS - 1) * DAY
  const daily = new Map<number, Map<number, number[]>>()
  for (const { day, row } of rows) {
    if (day < cutoff) continue
    const period = readNumber(row.SETT_PERIOD)
    const start = settlementTime(day, period)
    if (!Number.isFinite(start) || start + HALF_HOUR > now.getTime()) continue
    const components = COST_COLUMNS.map((column) => readNumber(row[column]))
    if (!components.every(Number.isFinite)) continue

    let periods = daily.get(day)
    if (!periods) {
      periods = new Map()
      daily.set(day, periods)
    }
    const previous = periods.get(period)
    const consistent = !previous || components.every((value, i) => value === previous[i])
    periods.set(period, consistent ? components : components.map(() => NaN))
  }
  const days: BalancingCostDay[] = []
  for (const [day, periods] of [...daily].sort(([a], [b]) => a - b)) {
    if (periods.size !== settlementPeriods(day)) continue
    const components = COST_COLUMNS.map((_, i) =>
      [...periods.values()].reduce((sum, row) => sum + row[i], 0),
    )
    const cost = components.reduce((sum, value) => sum + value, 0)
    if (Number.isFinite(cost))
      days.push({
        date: dateText(day),
        costGbp: Number(cost.toFixed(2)),
        components: components.map((c) => Number(c.toFixed(2))),
      })
  }
  if (!days.length) throw new Error('NESO Daily Balancing Costs has no complete settlement days')
  return days
}

export async function fetchThermalConstraintCosts(now = new Date()): Promise<BoundaryCostDay[]> {
  const rows = await annualRows(
    THERMAL,
    'Settlement Date',
    ['Constraint Group', ['Daily Cost GBP', 'Daily Cost (GBP)']],
    dayNumber(tradingDate.format(now)),
    COST_DAYS,
  )
  const cutoff = newestDay(rows) - (COST_DAYS - 1) * DAY
  const daily = new Map<string, BoundaryCostDay>()
  for (const { day, row } of rows) {
    if (day < cutoff) continue
    const boundary = row['Constraint Group']
    const rawCost = row['Daily Cost GBP'] ?? row['Daily Cost (GBP)']
    const costGbp = readNumber(rawCost?.replace(/,(?=\d{3}(?:,|$))/g, ''))
    if (!boundary || !Number.isFinite(costGbp)) continue
    const date = dateText(day)
    daily.set(`${date} ${boundary}`, { date, boundary, costGbp })
  }
  if (!daily.size) throw new Error('NESO Thermal Constraint Costs has no valid boundary costs')
  return [...daily.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.boundary.localeCompare(b.boundary),
  )
}

export async function fetchNetworkCosts(now = new Date()): Promise<ConstraintDay[]> {
  const today = dayNumber(tradingDate.format(now))
  const rows = await annualRows(BREAKDOWN, 'Date', BREAKDOWN_COLUMNS, today, COST_DAYS)
  const cutoff = newestDay(rows) - (COST_DAYS - 1) * DAY
  const days = new Map<string, ConstraintDay>()
  for (const { day, row } of rows) {
    if (day < cutoff || day >= today) continue
    const components = BREAKDOWN_COLUMNS.map((key) => readNumber(row[key]))
    if (!components.every(Number.isFinite)) continue
    const [largestLoss, inertia, voltage, thermal] = components
    const date = dateText(day)
    days.set(date, {
      date,
      largestLoss,
      inertia,
      voltage,
      thermal,
      costGbp: Number(components.reduce((s, n) => s + n, 0).toFixed(2)),
    })
  }
  if (!days.size) throw new Error('No nationwide constraints breakdown')
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export async function fetchCosts(now = new Date()): Promise<CostData> {
  const [gbBalancing, thermalConstraints] = await Promise.all([
    fetchBalancingCosts(now),
    fetchThermalConstraintCosts(now),
  ])
  return { gbBalancing, thermalConstraints }
}
