import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cables,
  estimateDemand,
  estimateTrade,
  exchange,
  findAt,
  historyEnding,
  lastChange,
  linkTotals,
  neighbours,
  netFor,
  output,
} from '../shared/power.ts'
import { annualBill, initialQuarter, regions } from '../shared/bills.ts'
import { regionCodes } from '../shared/context.ts'
import type { GridFrame } from '../shared/grid.ts'
import { CYCLE, HOUR, MINUTE } from '../shared/snapshot.ts'
import { gbTime, money, unitPence, zone } from '../src/format.ts'
import { readFileSync } from 'node:fs'

const base = Date.parse('2026-10-25T00:00:00Z')
const time = (minute: number) => new Date(base + minute * MINUTE).toISOString()
const price = (minute: number, value: number) => ({ time: time(minute), value })
function grid(minute: number, extra = 0): GridFrame {
  const links = Object.fromEntries(cables.map((c) => [c.id, 0]))
  // Two neighbouring systems can buy and sell simultaneously over separate links.
  Object.assign(links, { INTFR: 1200 + extra, INTELEC: -360, INTIFA2: -240, INTNEM: -1200 })
  return { time: time(minute), links, fuels: { WIND: 16500, PS: -500, NUCLEAR: 3000, OTHER: 0 } }
}
test('all ten cables are unique and gross power is counted before grouping by neighbour', () => {
  assert.equal(cables.length, 10)
  assert.equal(new Set(cables.map((c) => c.id)).size, 10)
  assert.equal(neighbours.length, 7)
  const frame = grid(0)
  assert.deepEqual(exchange(frame), { incoming: 1200, outgoing: 1800, net: -600 })
  assert.equal(output(frame), 19500)
  frame.fuels.PS = 250
  assert.equal(output(frame), 19750)
  const france = neighbours.find((n) => n.slug === 'fr')!
  assert.equal(netFor(frame, france), 600)
  assert.deepEqual(linkTotals([frame], france), { imported: 100, exported: 50 })
  assert.deepEqual(linkTotals([frame]), { imported: 100, exported: 150 })
  assert.deepEqual(lastChange([frame, grid(5, 150)])?.ranked[0], { name: 'IFA', delta: 150 })
  assert.equal(lastChange([frame, grid(10)]), undefined)
})
test('trade uses exact matched settlement intervals and preserves negative and zero prices', () => {
  const frames = [grid(0), grid(5), grid(25), grid(30), grid(60), grid(90)]
  assert.deepEqual(estimateTrade(frames, [price(0, 100), price(30, -50), price(90, 0)]), {
    imports: 25000,
    exports: 37500,
    matched: 5,
  })
  assert.deepEqual(estimateTrade(frames, []), { imports: 0, exports: 0, matched: 0 })
  assert.equal(findAt([price(0, 16)], base + HOUR / 2, HOUR / 2), undefined)
  assert.equal(findAt([price(30, 22)], base), undefined)
})
test('national demand matches half-hour prices, drops gaps and uses a separate 24h window', () => {
  const demand = [price(-1470, 2000), price(-60, 1000), price(-30, 1000), price(0, 2000)]
  const prices = [price(-1470, 30), price(-60, 50), price(0, -10)]
  assert.deepEqual(estimateDemand(demand, prices), {
    matched: 2,
    mwh: 1500,
    cost: 15000,
    end: base + HOUR / 2,
  })
  assert.equal(estimateDemand([], prices), undefined)
})
test('a calendar clock change still has 288 five minute intervals in a rolling day', () => {
  const frames = Array.from({ length: 300 }, (_, i) => grid(i * 5))
  assert.equal(historyEnding(frames, base + 299 * CYCLE).length, 288)
  assert.equal(gbTime(base), gbTime(base + HOUR))
  assert.notEqual(zone(base), zone(base + HOUR))
})
test('wholesale prices in pence per household unit preserve zero and negative prices', () => {
  assert.equal(unitPence(100), '10.00p')
  assert.equal(unitPence(150.93), '15.09p')
  assert.equal(unitPence(99.95), '10.00p')
  assert.equal(unitPence(0), '0.00p')
  assert.equal(unitPence(-23.56), '-2.36p')
})
test('the example household pays for electricity used and 365 daily charges', () => {
  const bill = annualBill('GB', 2500, 0)
  assert.equal(money(bill.energy), '£658.00')
  assert.equal(money(bill.fixed), '£200.13')
  assert.equal(money(bill.total), '£858.13')
  assert.equal(money(bill.total / 12), '£71.51')
  assert.equal(money(annualBill('GB', 0, 0).total), '£200.13')
})
test('electricity-only Ofgem benchmarks align with the shape and consumption codes', () => {
  const shapes = JSON.parse(readFileSync('public/data/regions.json', 'utf8'))
  assert.deepEqual(new Set(regions), new Set(Object.keys(shapes)))
  assert.deepEqual(new Set(regions), new Set(regionCodes))
  const south = annualBill('_N', 2500, 0)
  assert.equal(south.total.toFixed(2), '876.79')
  assert.equal(annualBill('_N', 0, 0).total.toFixed(2), '224.14')
  assert.equal(annualBill('_P', 2500, 1).total.toFixed(2), '1010.96')
  assert.equal(annualBill('_D', 2500, 1).total.toFixed(2), '1107.64')
  assert.equal(annualBill('GB', 2500, 0).unit.toFixed(2), '26.32')
  assert.equal(annualBill('GB', 2500, 1).standing.toFixed(2), '54.77')
  assert.equal(initialQuarter(new Date('2026-12-31T23:59:00Z')), 0)
  assert.equal(initialQuarter(new Date('2027-01-01T00:00:00Z')), 1)
  assert.equal(initialQuarter(new Date('2028-01-01T00:00:00Z')), 1)
  for (const id of regions)
    for (const quarter of [0, 1]) {
      const b = annualBill(id, 4000, quarter)
      assert.ok(Math.abs((b.unit * 4000 + 365 * b.standing) / 100 - b.total) < 0.001)
    }
})
