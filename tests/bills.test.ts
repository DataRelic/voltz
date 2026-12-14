import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  annualBill,
  billDate,
  billYear,
  pastBill,
  regions,
  yearAtRates,
  householdHistory,
  survey,
  surveyMonth,
} from '../shared/bills.ts'
import { priceCaps } from '../shared/caps.ts'

const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' should equal ' + expected)

test('each Ofgem table reproduces the published GB unit and daily rates after VAT', () => {
  for (const q of priceCaps) {
    for (const fuel of ['electricity', 'gas'] as const) {
      const rate = q[fuel]
      assert.deepEqual(Object.keys(rate.charges).sort(), [...regions].sort())
      const benchmark =
        q.start < '2026-01-01' ? [3100, 12000] : q.start < '2026-07-01' ? [2700, 11500] : [2500, 9500]
      assert.equal(rate.benchmark, benchmark[fuel === 'gas' ? 1 : 0])
      assert.equal(rate.vat, fuel === 'gas' || q.start < '2026-10-01' ? 5 : 0)
      const gross = (100 + rate.vat) / regions.length
      const charges = Object.values(rate.charges)
      const daily = (charges.reduce((sum, [fixed]) => sum + fixed, 0) * gross) / 365
      const unit =
        (charges.reduce((sum, [fixed, full]) => sum + full - fixed, 0) * gross) / rate.benchmark
      assert.equal(daily.toFixed(2), rate.daily.toFixed(2), q.label + ' ' + fuel)
      assert.equal(unit.toFixed(2), rate.unit.toFixed(2), q.label + ' ' + fuel)
    }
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
  assert.equal(jan.periods.at(-1)?.cap.electricity.unit, 26.32)
  assert.equal(billYear('2027-01-02')!.periods.at(-1)?.days, 1)
  assert.equal(billYear('2027-01-02')!.periods.at(-1)?.cap.electricity.unit, 32.69)
})

test('every supported day is fully covered without gaps or double counting across regions', () => {
  for (let t = Date.parse('2025-10-01'); t <= Date.parse('2027-04-01'); t += 86400000) {
    const year = billYear(billDate(t))!
    assert.equal(
      year.periods.reduce((sum, p) => sum + p.days, 0),
      365,
    )
    close(
      year.periods.reduce((sum, p) => sum + p.share, 0),
      1,
    )
    close(
      year.periods.reduce((sum, p) => sum + p.gasShare, 0),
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
  assert.equal(billYear('2025-09-30'), null)
  assert.equal(billYear('2027-04-02'), null)
  assert.equal(
    billYear(
      '2026-12-14',
      priceCaps.filter((q) => q.start !== '2026-04-01'),
    ),
    null,
  )
  for (const end of ['2026-03-30', '2026-04-01']) {
    assert.equal(
      billYear(
        '2026-12-14',
        priceCaps.map((c) => (c.start === '2026-01-01' ? { ...c, end } : c)),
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

test('survey means remain separate from the tariff calculator and include all UK households', () => {
  assert.equal(surveyMonth(survey.latest.electricity).toFixed(2), '86.67')
  assert.equal(survey.latest.electricity * 52, 1040)
  assert.equal(surveyMonth(survey.latest.gas).toFixed(2), '61.10')
  assert.equal(survey.previous.electricity * 52, 1118)
})

test('today, a rolling year and the preceding year give three different comparisons', () => {
  const latest = billYear('2026-12-14')!
  const prior = billYear(latest.start)!
  assert.equal(prior.start, '2024-12-14')
  assert.equal(prior.end, '2025-12-13')
  const use = { electricity: { usage: 2500 }, gas: { usage: 9500 } }
  const older = householdHistory('GB', use, prior)
  const past = householdHistory('GB', use, latest)
  const current = yearAtRates('GB', use, 0)
  assert.equal(older.electricity.total.toFixed(2), '846.95')
  assert.equal(past.electricity.total.toFixed(2), '863.21')
  assert.equal(current.electricity.total.toFixed(2), '858.13')
  assert.equal(older.gas!.total.toFixed(2), '729.38')
  assert.equal(past.gas!.total.toFixed(2), '734.67')
  close(current.gas!.total, 9500 * 0.0797 + 365 * 0.2968)
  close(current.total, 1723.6115)
  assert.equal(past.total.toFixed(2), '1597.88')
  assert.equal((past.total / 12).toFixed(2), '133.16')
  assert.equal((annualBill('GB', 3800, 0).total / 12).toFixed(2), '100.02')
  close(yearAtRates('GB', use, 1).total, 2166.583)
})

test('mains gas has its own winter consumption profile, VAT and daily charge', () => {
  const year = billYear('2027-01-01')!
  const use = { electricity: { usage: 0 }, gas: { usage: 9500 } }
  for (const area of ['GB', ...regions]) {
    const withGas = householdHistory(area, use, year)
    const without = householdHistory(area, { electricity: use.electricity }, year)
    assert.equal(without.gas, null)
    close(without.total, withGas.electricity.total)
    close(withGas.total - without.total, withGas.gas!.total)
    const gas = withGas.gas!
    ;[3800, 1900, 950, 2850].forEach((kwh, i) => close(gas.periods[i].kwh, kwh))
    const connected = yearAtRates(area, { ...use, gas: { usage: 0 } }, 0)
    assert.ok(connected.gas!.fixed > 0)
    close(connected.gas!.total, connected.gas!.fixed)
    close(connected.electricity.energy, 0)
  }
  close(annualBill('_P', 9500, 0, 'gas').total, 816.02 * 1.05)
  close(annualBill('_P', 0, 0, 'gas').total, 103.85 * 1.05)
  const custom = householdHistory('GB', { ...use, gas: { usage: 9500, actual: [0, 0, 0, 9500] } }, year)
  close(custom.gas!.energy, 9500 * 0.0797)
  close(custom.electricity.energy, 0)
})
