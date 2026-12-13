import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { units } from '../shared/units.ts'
import type { Station } from '../shared/stations.ts'
import { weatherSites } from '../shared/context.ts'
import { parsePlans, settlementAt, fetchPlans } from '../server/plans.ts'
import { MINUTE } from '../shared/snapshot.ts'

const instant = Date.parse('2026-12-13T21:30:00Z')
const date = (min: number) => new Date(instant + min * MINUTE).toISOString()
function row(unit: string, from: number, to: number, levelFrom: number, levelTo = levelFrom) {
  return {
    dataset: 'PN',
    ...settlementAt(instant),
    timeFrom: date(from),
    timeTo: date(to),
    levelFrom,
    levelTo,
    nationalGridBmUnit: unit,
  }
}

test('every allow-listed unit is unique and the seven weather points match the station atlas', () => {
  const stations: Station[] = JSON.parse(readFileSync('public/data/stations.json', 'utf8'))
  const ids = new Set(stations.map((site) => site.id))
  for (const id of Object.keys(units)) assert.ok(ids.has(id), id)
  const codes = Object.values(units).flat()
  assert.equal(new Set(codes).size, codes.length)
  for (const place of weatherSites) {
    const site = stations.find((s) => units[s.id]?.some((key) => key.startsWith(place.code + '-')))
    assert.ok(site, place.name)
    assert.equal(site.lon, place.lon)
    assert.equal(site.lat, place.lat)
  }
})

test('normalise UK settlement periods over short and long days', () => {
  const at = (s: string) => settlementAt(Date.parse(s + 'Z'))
  assert.deepEqual(at('2026-03-29T22:30'), { settlementDate: '2026-03-29', settlementPeriod: 46 })
  assert.deepEqual(at('2026-03-29T23:00'), { settlementDate: '2026-03-30', settlementPeriod: 1 })
  assert.deepEqual(at('2026-10-25T00:00'), { settlementDate: '2026-10-25', settlementPeriod: 3 })
  assert.deepEqual(at('2026-10-25T01:00'), { settlementDate: '2026-10-25', settlementPeriod: 5 })
  assert.deepEqual(at('2026-10-25T23:30'), { settlementDate: '2026-10-25', settlementPeriod: 50 })
})
test('plans integrate linear ramps and require a complete, non-overlapping trace for every listed unit', () => {
  const rows = [
    row('TORN-1', 10, 30, 120),
    row('TORN-1', 0, 10, 0, 120),
    row('TORN-2', 0, 30, 400, 600),
    row('DRAXX-1', 0, 30, 300),
    row('PEHE-1', 0, 20, 20),
    row('PEHE-1', 19, 30, 0),
    row('PNYCW-1', 0, 30, 0),
    row('GLNDO-1', 0, 30, -15),
    row('WBURB-41', 0, 30, 30),
    { ...row('PEHE-1', 20, 30, 800), settlementPeriod: 1 },
  ]
  assert.deepEqual(parsePlans(rows, instant), {
    time: date(0),
    mw: { 'dukes-nuc-000132': 600, 'repd-4595': 0, 'dukes-hnf-000327': -15 },
  })
})
test('only the next uncached period is requested after priming', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async (input: URL | string | Request) => {
    const params = new URL(String(input)).searchParams
    const n = Number(params.get('settlementPeriod'))
    const m = (n - 44) * 30
    return Response.json({ data: [{ ...row('PEHE-1', m, m + 30, n), settlementPeriod: n }] })
  })
  const then = await fetchPlans(new Date(instant))
  assert.equal(then.length, 3)
  assert.equal(mock.mock.callCount(), 3)
  await fetchPlans(new Date(instant + 10 * MINUTE), then)
  assert.equal(mock.mock.callCount(), 3)
  const next = await fetchPlans(new Date(instant + 30 * MINUTE), then)
  assert.equal(mock.mock.callCount(), 4)
  assert.equal(next.at(-1)?.time, date(60))
})
