import { priceCaps, type Rates } from './caps.ts'

// The two comparable quarters in the price selector and the cost allowance chart.
export const quarters = priceCaps.slice(-2)
export const usageSource =
  'https://assets.publishing.service.gov.uk/media/69ca899fb111d64c49bb3d7c/domestic-energy-prices-methodology.pdf#page=12'
export const maxUsage = 15000
export const maxGasUsage = 60000
export const typicalUsageSource =
  'https://www.ofgem.gov.uk/sites/default/files/2026-05/Review%20of%20typical%20domestic%20consumption%20values%20decision.pdf#page=7'
export const typicalUsage = { electricity: 2500, gas: 9500 }
export type Fuel = keyof typeof typicalUsage
function surveyYear(yearEnding: number, electricity: number, gas: number) {
  return {
    yearEnding,
    electricity,
    gas,
    label: 'Apr ' + (yearEnding - 1) + ' – Mar ' + yearEnding,
    short: yearEnding - 1 + '/' + String(yearEnding).slice(-2),
  }
}
export const survey = {
  source:
    'https://www.ons.gov.uk/peoplepopulationandcommunity/personalandhouseholdfinances/expenditure/datasets/familyspendingworkbook1detailedexpenditureandtrends',
  // Family Spending, workbook 1, table A1. Pounds per week across ALL UK
  // households, including homes with no gas. Spending is in nominal pounds.
  previous: surveyYear(2024, 21.5, 17),
  latest: surveyYear(2025, 20, 14.1),
}
export const surveyMonth = (weekly: number) => (weekly * 52) / 12

export const names: Record<string, string> = {
  _G: 'North West England',
  _F: 'North East England',
  _M: 'Yorkshire',
  _P: 'Northern Scotland',
  _H: 'Southern England',
  _N: 'Southern Scotland',
  _D: 'N Wales & Merseyside',
  _C: 'London',
  _J: 'South East England',
  _A: 'Eastern England',
  _B: 'East Midlands',
  _E: 'West Midlands',
  _L: 'South West England',
  _K: 'Southern Wales',
  GB: 'GB average',
}
export const regions = Object.keys(quarters[0].electricity.charges)

const londonDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' })
export const billDate = (time: number | Date) => londonDate.format(time)
export function initialQuarter(now: Date) {
  const today = billDate(now)
  return Math.max(
    0,
    quarters.findLastIndex((q) => q.start <= today),
  )
}

function rateFor(region: string, cap: Rates) {
  if (region === 'GB') return { standing: cap.daily, unit: cap.unit }
  const [fixed, base] = cap.charges[region]
  const penceWithTax = 100 + cap.vat
  return {
    standing: (fixed * penceWithTax) / 365,
    unit: ((base - fixed) * penceWithTax) / cap.benchmark,
  }
}

function cost(region: string, kwh: number, days: number, cap: Rates) {
  const { standing, unit } = rateFor(region, cap)
  const fixed = (standing * days) / 100
  const energy = (unit * kwh) / 100
  return {
    region,
    name: names[region],
    days,
    kwh,
    standing,
    unit,
    fixed,
    energy,
    total: fixed + energy,
  }
}

export function annualBill(region: string, usage: number, quarter: number, fuel: Fuel = 'electricity') {
  return cost(region, usage, 365, quarters[quarter][fuel])
}

export function electricityAtMonthRates(month: string) {
  const day = month + '-01'
  const quarter = priceCaps.find((q) => q.start <= day && q.end >= day)
  return quarter ? cost('GB', typicalUsage.electricity, 365, quarter.electricity).total : null
}

// DESNZ quarterly use is 1,020 / 680 / 680 / 1,020 kWh for standard
// electricity and 4,480 / 2,240 / 1,120 / 3,360 kWh for domestic gas.
// Scale those proportions to the chosen home. Split a season straddling
// the anniversary by its actual days, including 29 February where relevant.
const seasonShare = [0.3, 0.2, 0.2, 0.3]
const gasSeasonShare = [0.4, 0.2, 0.1, 0.3]
const day = 86_400_000
const iso = (time: number) => new Date(time).toISOString().slice(0, 10)

// Use calendar dates, never elapsed UK hours. A 23 or 25 hour day still has
// one standing charge. Today is excluded because it is not yet a complete day.
export function billYear(today: string, caps = priceCaps) {
  const [year, month, date] = today.split('-').map(Number)
  const stop = Date.parse(today)
  const first = Date.UTC(year - 1, month - 1, month === 2 && date === 29 ? 28 : date)
  const periods = []
  const seasonDays = [0, 0, 0, 0]
  let next = first
  for (const cap of caps) {
    const start = Math.max(first, Date.parse(cap.start))
    const end = Math.min(stop, Date.parse(cap.end) + day)
    if (start >= end) continue
    // Fail closed on missing or overlapping prices, even for one day.
    if (start !== next) return null
    next = end
    const season = Math.floor(new Date(start).getUTCMonth() / 3)
    const days = (end - start) / day
    seasonDays[season] += days
    periods.push({ cap, season, start: iso(start), end: iso(end - day), days })
  }
  if (next !== stop) return null
  return {
    start: iso(first),
    end: iso(stop - day),
    days: (stop - first) / day,
    periods: periods.map(({ season, ...period }) => ({
      ...period,
      share: (seasonShare[season] * period.days) / seasonDays[season],
      gasShare: (gasSeasonShare[season] * period.days) / seasonDays[season],
    })),
  }
}

export type BillYear = NonNullable<ReturnType<typeof billYear>>

export function pastBill(
  region: string,
  usage: number,
  year: BillYear,
  actual?: number[],
  fuel: Fuel = 'electricity',
) {
  if (
    actual &&
    (actual.length !== year.periods.length ||
      actual.some((value) => !Number.isFinite(value) || value < 0) ||
      actual.reduce((sum, n) => sum + n, 0) !== usage)
  )
    throw new Error('Usage must cover all periods and match the annual total')
  const periods = year.periods.map(({ cap, start, end, days, share, gasShare }, i) => ({
    ...cost(region, actual?.[i] ?? usage * (fuel === 'gas' ? gasShare : share), days, cap[fuel]),
    cap,
    start,
    end,
  }))
  const fixed = periods.reduce((sum, p) => sum + p.fixed, 0)
  const energy = periods.reduce((sum, p) => sum + p.energy, 0)
  return {
    region,
    name: names[region],
    days: year.days,
    kwh: usage,
    periods,
    fixed,
    energy,
    total: fixed + energy,
  }
}

export type Consumption = { usage: number; actual?: number[] }
export type Household = { electricity: Consumption; gas?: Consumption }

// A home with no gas connection owes no gas standing charge. A connected
// home using zero kWh still pays the charge.
function household<T extends { region: string; name: string; total: number }>(
  electricity: T,
  gas: T | null,
) {
  return {
    region: electricity.region,
    name: electricity.name,
    electricity,
    gas,
    total: electricity.total + (gas?.total ?? 0),
  }
}

export function yearAtRates(region: string, use: Household, quarter: number) {
  return household(
    annualBill(region, use.electricity.usage, quarter),
    use.gas ? annualBill(region, use.gas.usage, quarter, 'gas') : null,
  )
}

export function householdHistory(region: string, use: Household, year: BillYear) {
  return household(
    pastBill(region, use.electricity.usage, year, use.electricity.actual),
    use.gas ? pastBill(region, use.gas.usage, year, use.gas.actual, 'gas') : null,
  )
}
