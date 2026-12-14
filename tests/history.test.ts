import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { annualBill, electricityAtMonthRates, quarters, typicalUsage } from '../shared/bills.ts'
import { HOUR } from '../shared/snapshot.ts'
import { settlementMidnight } from '../shared/settlement.ts'

const raw = readFileSync(new URL('../public/data/history.json', import.meta.url), 'utf8')
type Month = { month: string } & Record<
  'periods' | 'mixPeriods' | 'demandPeriods' | 'costDays',
  number
> &
  Record<
    'generation' | 'wind' | 'solar' | 'gas' | 'imports' | 'exports' | 'demand' | 'thermal',
    number | null
  >
const archive: Month[] = JSON.parse(raw)

test('history has consecutive British calendar months with complete half-hour coverage or gaps', () => {
  assert.equal(archive[0].month, '2020-01')
  assert.ok(archive.length >= 83)
  for (const [index, row] of archive.entries()) {
    const date = Date.UTC(2020, index, 1)
    assert.equal(row.month, new Date(date).toISOString().slice(0, 7))
    const next = Date.UTC(2020, index + 1, 1)
    const days = (next - date) / (24 * HOUR)
    assert.equal(row.periods, (settlementMidnight(next) - settlementMidnight(date)) / (HOUR / 2))
    for (const [actual, expected, keys] of [
      [row.mixPeriods, row.periods, ['generation', 'wind', 'gas', 'solar']],
      [row.demandPeriods, row.periods, ['demand', 'imports', 'exports']],
      [row.costDays, days, ['thermal']],
    ] as const) {
      assert.ok(Number.isInteger(actual) && actual >= 0 && actual <= expected)
      for (const field of keys) {
        if (actual < expected) assert.equal(row[field], null, field + ' must be missing if incomplete')
        else assert.ok(Number.isFinite(row[field]), 'Expected finite ' + field + ' for ' + row.month)
      }
    }
    if (row.generation !== null) assert.ok(row.generation >= row.wind! + row.gas! + row.solar!)
    if (row.demand !== null) assert.ok(row.demand > 0 && row.imports! >= 0 && row.exports! >= 0)
  }
  assert.equal(archive.find((r) => r.month === '2026-03')?.periods, 1486)
  assert.equal(archive.find((r) => r.month === '2026-10')?.periods, 1490)
})

test('home history uses the same fixed annual consumption, rates and charges as Bills', () => {
  assert.equal(electricityAtMonthRates('2023-01'), null)
  for (const [i, cap] of quarters.entries()) {
    const bill = annualBill('GB', typicalUsage.electricity, i)
    assert.equal(electricityAtMonthRates(cap.start.slice(0, 7)), bill.total)
    assert.equal(electricityAtMonthRates(cap.end.slice(0, 7)), bill.total)
  }
})
