import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { annualBill, billDate, billYear, pastBill, regions } from '../shared/bills.ts'
import { priceCaps } from '../shared/caps.ts'

const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' should equal ' + expected)

test('each Ofgem table reproduces the published GB unit and daily rates after VAT', () => {
  for (const [i, cap] of priceCaps.entries()) {
    assert.deepEqual(Object.keys(cap.charges).sort(), [...regions].sort())
    assert.equal(cap.benchmark, [3100, 2700, 2700, 2500, 2500, 2500][i])
    assert.equal(cap.vat, i < 4 ? 5 : 0)
    const gross = (100 + cap.vat) / regions.length
    const charges = Object.values(cap.charges)
    const daily = (charges.reduce((sum, [fixed]) => sum + fixed, 0) * gross) / 365
    const unit = (charges.reduce((sum, [fixed, full]) => sum + full - fixed, 0) * gross) / cap.benchmark
    assert.equal(daily.toFixed(2), cap.daily.toFixed(2), cap.label)
    assert.equal(unit.toFixed(2), cap.unit.toFixed(2), cap.label)
  }
})

test('the last 12 complete months use the rates and daily charge in force in each part of the year', () => {
  const year = billYear('2026-12-14')!
  assert.equal(year.start, '2025-12-14')
  assert.equal(year.end, '2026-12-13')
  const b = pastBill('GB', 2500, year)
  assert.equal(b.days, 365)
  assert.deepEqual(
    b.periods.map((p) => p.days),
    [18, 90, 91, 92, 74],
  )
  const usage = [(750 * 18) / 92, 750, 500, 500, (750 * 74) / 92]
  b.periods.forEach((p, i) => close(p.kwh, usage[i]))
  close(b.energy, (usage[0] * 26.35 + 750 * 27.69 + 500 * 24.67 + 500 * 26.11 + usage[4] * 26.32) / 100)
  close(b.fixed, (18 * 53.68 + 90 * 54.75 + 91 * 57.21 + 92 * 57.19 + 74 * 54.83) / 100)
  assert.equal(b.total.toFixed(2), '863.21')
  assert.equal((b.total - annualBill('GB', 2500, 0).total).toFixed(2), '5.08')
  assert.equal((b.total / 12).toFixed(2), '71.93')
  close(pastBill('GB', 0, year).total, b.fixed)
})

test('same usage can cost more or less at today’s rates across the two Scottish areas', () => {
  const year = billYear('2026-12-14')!
  const north = pastBill('_P', 2500, year)
  close(north.periods[0].unit, ((1010.86 - 212.04) * 105) / 3100)
  close(north.periods[1].standing, (215.75 * 105) / 365)
  close(north.periods[2].unit, ((843.4 - 200.11) * 105) / 2700)
  close(north.periods[3].unit, ((829.05 - 200.04) * 105) / 2500)
  close(north.periods[4].standing, (201.25 * 100) / 365)
  assert.equal(north.total.toFixed(2), '881.50')
  assert.ok(north.total > annualBill('_P', 2500, 0).total)
  assert.ok(pastBill('_N', 2500, year).total < annualBill('_N', 2500, 0).total)
})

test('period kWh replace seasonal assumptions while keeping daily charges on zero-use days', () => {
  const year = billYear('2027-01-01')!
  const winter = pastBill('GB', 1000, year, [1000, 0, 0, 0])
  const spring = pastBill('GB', 1000, year, [0, 1000, 0, 0])
  close(winter.fixed, spring.fixed)
  close(winter.energy, 276.9)
  close(spring.energy, 246.7)
  close(winter.periods[3].total, 92 * 0.5483)
  for (const usage of [[1000], [1000, 1, 0, 0], [1001, -1, 0, 0], [NaN, 0, 0, 0]])
    assert.throws(() => pastBill('GB', 1000, year, usage))
})

test('British midnight rolls the year independently of the visitor’s timezone, replay and clock changes', () => {
  assert.equal(billDate(Date.parse('2026-09-30T22:59:59Z')), '2026-09-30')
  assert.equal(billDate(Date.parse('2026-09-30T23:00:00Z')), '2026-10-01')
  assert.equal(billDate(Date.parse('2026-12-31T23:59:59Z')), '2026-12-31')
  const jan = billYear('2027-01-01')!
  assert.equal(jan.periods.length, 4)
  assert.equal(jan.periods.at(-1)?.cap.unit, 26.32)
  assert.equal(billYear('2027-01-02')!.periods.at(-1)?.days, 1)
  assert.equal(billYear('2027-01-02')!.periods.at(-1)?.cap.unit, 32.69)
})

test('every supported day is fully covered without gaps or double counting across regions', () => {
  for (let t = Date.parse('2026-10-01'); t <= Date.parse('2027-04-01'); t += 86400000) {
    const year = billYear(billDate(t))!
    assert.equal(
      year.periods.reduce((sum, p) => sum + p.days, 0),
      365,
    )
    close(
      year.periods.reduce((sum, p) => sum + p.share, 0),
      1,
    )
    for (const r of regions) {
      const b = pastBill(r, 15000, year)
      close(
        b.periods.reduce((sum, p) => sum + p.kwh, 0),
        15000,
      )
      close(
        b.periods.reduce((sum, p) => sum + p.total, 0),
        b.total,
      )
    }
  }
})

test('unpublished, incomplete and overlapping price histories are never extrapolated', () => {
  assert.equal(billYear('2026-09-30'), null)
  assert.equal(billYear('2027-04-02'), null)
  assert.equal(
    billYear(
      '2026-12-14',
      priceCaps.filter((_, i) => i !== 2),
    ),
    null,
  )
  for (const end of ['2026-03-30', '2026-04-01']) {
    assert.equal(
      billYear(
        '2026-12-14',
        priceCaps.map((c, i) => (i === 1 ? { ...c, end } : c)),
      ),
      null,
    )
  }
})

test('leap years charge each day once and preserve the annual kWh', () => {
  const shifted = priceCaps.map((q) => ({
    ...q,
    start: String(+q.start.slice(0, 4) + 2) + q.start.slice(4),
    end: String(+q.end.slice(0, 4) + 2) + q.end.slice(4),
  }))
  const year = billYear('2029-02-28', shifted)!
  assert.equal(year.days, 366)
  assert.equal(year.periods[0].days, 33)
  close(
    year.periods.reduce((sum, p) => sum + p.share, 0),
    1,
  )
  const next = billYear('2029-03-01', shifted)!
  assert.equal(next.days, 365)
})
