import { useMemo, useState } from 'react'
import {
  annualBill,
  billDate,
  billYear,
  initialQuarter,
  householdHistory,
  quarters,
  regions,
  typicalUsage,
  yearAtRates,
  type Fuel,
} from '../shared/bills.ts'

// Entered usage belongs to specific dates. Keep it in memory only, and use
// the seasonal estimate again when a new UK day changes those dates.
function useMeter(fuel: Fuel, today: string) {
  const [usage, changeUsage] = useState(typicalUsage[fuel])
  const [entries, setEntries] = useState<{ today: string; values: number[] }>()
  const actual = entries?.today === today ? entries.values : undefined
  return {
    usage,
    actual,
    setUsage: (kwh: number) => {
      changeUsage(kwh)
      setEntries(undefined)
    },
    setPeriods: (values: number[]) => {
      changeUsage(values.reduce((sum, n) => sum + n, 0))
      setEntries({ today, values })
    },
  }
}

export function useBilling(clock: number) {
  const [region, setRegion] = useState('GB')
  const [withGas, setWithGas] = useState(false)
  const [selection, select] = useState<number>()
  const [showPast, setShowPast] = useState(true)
  const today = billDate(clock)
  const electricity = useMeter('electricity', today)
  const gas = useMeter('gas', today)
  const year = useMemo(() => billYear(today), [today])
  const priorYear = useMemo(() => year && billYear(year.start), [year])
  const currentQuarter = initialQuarter(new Date(clock))
  const quarter = selection ?? currentQuarter
  const cap = quarters[quarter]
  const current = today >= cap.start && today <= cap.end
  const historical = showPast && !!year
  const period = cap.label.replace(' – ', '–')
  const label = current ? 'today’s prices' : period + ' prices'

  const use = useMemo(
    () => ({
      electricity: { usage: electricity.usage, actual: electricity.actual },
      gas: withGas ? { usage: gas.usage, actual: gas.actual } : undefined,
    }),
    [electricity.usage, electricity.actual, withGas, gas.usage, gas.actual],
  )
  const rows = useMemo(
    () =>
      regions
        .map((r) =>
          historical && year ? householdHistory(r, use, year) : yearAtRates(r, use, quarter),
        )
        .sort((a, b) => b.total - a.total),
    [historical, year, use, quarter],
  )
  const past = year && householdHistory(region, use, year)
  const previous =
    priorYear && year?.periods.length === priorYear.periods.length
      ? householdHistory(region, use, priorYear)
      : null
  const projected = yearAtRates(region, use, quarter)
  const shown = historical && past ? past : projected
  const gb = historical && year ? householdHistory('GB', use, year) : yearAtRates('GB', use, quarter)
  // Markets always compares against the tariff in force today, independently
  // of a replayed wholesale price or a different quarter previewed on Bills.
  const retail = quarters.findIndex((q) => q.start <= today && today <= q.end)
  const hasEntries =
    region !== 'GB' ||
    withGas ||
    electricity.usage !== typicalUsage.electricity ||
    gas.usage !== typicalUsage.gas ||
    !!electricity.actual ||
    !!gas.actual
  function reset() {
    // Reset both meters, including any hidden gas entries and period splits.
    electricity.setUsage(typicalUsage.electricity)
    gas.setUsage(typicalUsage.gas)
    setWithGas(false)
    setRegion('GB')
    select(undefined)
    setShowPast(true)
  }
  return {
    hasEntries,
    reset,
    region,
    setRegion,
    electricity,
    gas,
    withGas,
    setWithGas,
    quarter,
    cap,
    current,
    label,
    period,
    year,
    priorYear,
    historical,
    rows,
    past,
    previous,
    projected,
    shown,
    gb,
    retail: retail < 0 ? null : annualBill(region, electricity.usage, retail),
    showElectricityToday: () => {
      setWithGas(false)
      select(undefined)
      setShowPast(false)
    },
    setShowPast,
    setQuarter: (i: number) => {
      select(i)
      setShowPast(false)
    },
  }
}
