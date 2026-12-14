import { useMemo, useState } from 'react'
import {
  annualBill,
  billDate,
  billYear,
  initialQuarter,
  pastBill,
  quarters,
  regions,
} from '../shared/bills.ts'

// One calculator feeds the summary, map, rankings and explanation. User-entered
// kWh belong to specific dates and stay in memory only for this page session.
export function useBilling(clock: number) {
  const [region, setRegion] = useState('GB')
  const [usage, changeUsage] = useState(2500)
  const [entries, setEntries] = useState<{ today: string; values: number[] }>()
  const [selection, select] = useState<number>()
  const [showPast, setShowPast] = useState(true)
  const today = billDate(clock)
  const year = useMemo(() => billYear(today), [today])
  const actual = entries?.today === today ? entries.values : undefined
  const quarter = selection ?? initialQuarter(new Date(clock))
  const cap = quarters[quarter]
  const current = today >= cap.start && today <= cap.end
  const historical = showPast && !!year
  const period = cap.label.replace(' – ', '–')
  const label = current ? 'today’s prices' : period + ' prices'

  const rows = useMemo(
    () =>
      regions
        .map((r) =>
          historical && year ? pastBill(r, usage, year, actual) : annualBill(r, usage, quarter),
        )
        .sort((a, b) => b.total - a.total),
    [historical, year, usage, quarter, actual],
  )
  const past = year && pastBill(region, usage, year, actual)
  const projected = annualBill(region, usage, quarter)
  const shown = historical && past ? past : projected
  const gb = historical && year ? pastBill('GB', usage, year, actual) : annualBill('GB', usage, quarter)

  return {
    region,
    setRegion,
    usage,
    quarter,
    cap,
    current,
    label,
    period,
    year,
    historical,
    actual,
    rows,
    past,
    projected,
    shown,
    gb,
    setShowPast,
    setQuarter: (i: number) => {
      select(i)
      setShowPast(false)
    },
    setUsage: (kwh: number) => {
      changeUsage(kwh)
      setEntries(undefined)
    },
    setPeriods: (values: number[]) => {
      changeUsage(values.reduce((sum, n) => sum + n, 0))
      setEntries({ today, values })
      setShowPast(true)
    },
  }
}
