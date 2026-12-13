import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import type { GridFrame } from '../shared/grid.ts'
import { annualBill, regions } from '../shared/bills.ts'
import { billBreakdown, bottleneckCost, capRows, latestPricedHour } from '../shared/evidence.ts'
import { cables, estimateTrade, sum } from '../shared/power.ts'
import { CYCLE, HOUR } from '../shared/snapshot.ts'

const start = Date.parse('2026-10-25T00:00:00Z')
const stamp = (i: number) => new Date(start + i * CYCLE).toISOString()
const prices = [
  { time: stamp(0), value: 100 },
  { time: stamp(6), value: -10 },
]
function grid(n = 12): GridFrame[] {
  return Array.from({ length: n }, (_, i) => ({
    time: stamp(i),
    links: { ...Object.fromEntries(cables.map((c) => [c.id, 0])), INTIFA2: 1200, INTFR: -900 },
    fuels: {},
  }))
}

test('gross imports and exports remain separate across the repeated hour and signed prices', () => {
  const hour = latestPricedHour(grid(), prices)!
  assert.equal(hour.start, start)
  assert.equal(hour.end, start + HOUR)
  assert.equal(hour.behind, 0)
  assert.equal(hour.links.length, 10)
  assert.equal(hour.imported, 1200)
  assert.equal(hour.exported, 900)
  assert.equal(hour.imports, 54000)
  assert.equal(hour.exports, 40500)
  assert.equal(hour.imports, estimateTrade(grid(), prices).imports)
  assert.equal(hour.links[0].imports, hour.imports)
  assert.equal(hour.links[1].exports, hour.exports)
})

test('a cable can reverse and a negative index can give imports a negative value', () => {
  const frames = grid()
  for (const f of frames.slice(0, 6)) f.links.INTIFA2 = -1200
  const hour = latestPricedHour(frames, prices)!
  assert.equal(hour.imported, 600)
  assert.equal(hour.imports, -6000)
  assert.equal(hour.exported, 1500)
  assert.equal(hour.exports, 100500)
  assert.equal(hour.links[0].exported, 600)
  assert.equal(
    latestPricedHour(
      grid(),
      prices.map((p) => ({ ...p, value: 0 })),
    )!.imports,
    0,
  )
})

test('the latest rolling hour advances by five minutes and late index data has a one-hour limit', () => {
  assert.equal(latestPricedHour(grid(13), prices)?.behind, CYCLE)
  assert.equal(latestPricedHour(grid(24), prices)?.behind, HOUR)
  assert.equal(latestPricedHour(grid(25), prices), undefined)
  const hour = latestPricedHour(grid(13), [...prices, { time: stamp(12), value: 50 }])!
  assert.equal(hour.start, start + CYCLE)
  assert.equal(hour.imports, 49000)
  assert.equal(hour.behind, 0)
})

test('an incomplete hour never shows a zero or an extrapolated price', () => {
  for (const frames of [[], grid(11), grid(13).filter((_, i) => i !== 5)]) {
    assert.equal(latestPricedHour(frames, prices), undefined)
  }
  assert.equal(latestPricedHour(grid(), prices.slice(1)), undefined)
  assert.equal(latestPricedHour(grid(), [{ time: stamp(-1), value: 99 }, prices[1]]), undefined)
  const frames = grid()
  delete frames[0].links.INTNED
  assert.equal(latestPricedHour(frames, prices), undefined)
  frames[0].links.INTNED = NaN
  assert.equal(latestPricedHour(frames, prices), undefined)
})

test('daily thermal cost uses actual settlement hours and retains negative costs', () => {
  for (const [date, hours] of [
    ['2026-03-29', 23],
    ['2026-06-02', 24],
    ['2026-10-25', 25],
  ] as const) {
    const day = {
      date,
      thermal: -20 * hours,
      largestLoss: 50,
      voltage: 25,
      inertia: 75,
      costGbp: 150 - 20 * hours,
    }
    assert.deepEqual(bottleneckCost(day), { hours, rate: -20 })
  }
})

test('Ofgem component totals reconcile to each regional cap and the published national rates', () => {
  assert.deepEqual(Object.keys(capRows).sort(), ['GB', ...regions].sort())
  for (const area of Object.keys(capRows)) {
    const { previous, next, difference, rows } = billBreakdown(area)
    const tolerance = area === 'GB' ? 0.1 : 0.01
    assert.ok(Math.abs(previous - annualBill(area, 2500, 0).total) < tolerance, area)
    assert.ok(Math.abs(next - annualBill(area, 2500, 1).total) < tolerance, area)
    assert.ok(Math.abs(difference - sum(rows.map((r) => r.difference))) < 1e-6)
  }
  const gb = billBreakdown('GB')
  assert.equal(gb.difference.toFixed(2), '158.96')
  assert.equal(gb.rows[0].difference.toFixed(2), '149.33')
  assert.ok(billBreakdown('_P').rows[1].before > billBreakdown('_C').rows[1].before)
})
