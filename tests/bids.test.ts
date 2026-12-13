import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { windPayments, windBidLoader } from '../server/bids.ts'
import { validCache } from '../server/feeds.ts'
import { compareReductions } from '../shared/reductions.ts'
import { CYCLE, HOUR, MINUTE } from '../shared/snapshot.ts'
import { cables } from '../shared/power.ts'
import { latestWindHour } from '../shared/evidence.ts'
import { flowMw } from '../src/format.ts'

const start = Date.parse('2026-10-25T00:00:00Z')
const iso = (minutes: number) => new Date(start + minutes * MINUTE).toISOString()
const wind = new Set(['T_EXAMPLE-1', 'T_EXAMPLE-2'])
const row = (id = 1, period = 0, revision = 48) => ({
  startTime: iso(period * 30),
  createdDateTime: iso(period * 30 + revision),
  bmUnit: 'T_EXAMPLE-' + id,
  nationalGridBmUnit: 'EXAMPLE-' + id,
})
const takes = [
  { ...row(), acceptanceId: 1, totalVolumeAccepted: -40 },
  { ...row(), acceptanceId: 2, totalVolumeAccepted: -15 },
  { ...row(2), acceptanceId: 3, totalVolumeAccepted: -25 },
  { ...row(3), acceptanceId: 4, totalVolumeAccepted: -100 },
]
const cash = [
  { ...row(), totalCashflow: 360.25 },
  { ...row(2), totalCashflow: -56.75 },
  { ...row(3), totalCashflow: 999 },
]
const now = start + 3 * HOUR
const primary = windPayments(takes, cash, wind, now)[0]

test('Elexon bid totals count multiple acceptances once each and one signed cashflow per wind unit', () => {
  const results = windPayments([...takes, takes[0]], [...cash, cash[0]], wind, now)
  assert.equal(results.length, 1)
  assert.equal(primary.totalMw, 160)
  assert.deepEqual(results[0].sites, [
    { code: 'EXAMPLE', name: 'EXAMPLE', mw: 160, received: 360.25, returned: 56.75 },
  ])
  assert.equal(results[0].received, 360.25)
  assert.equal(results[0].returned, 56.75)
  const cached = { updated: iso(170), data: results }
  assert.ok(validCache('windBids', cached))
  assert.ok(!validCache('windBids', { ...cached, data: [{ ...primary, returned: -5 }] }))
  assert.ok(!validCache('windBids', { ...cached, data: [{ ...primary, sites: [null] }] }))
})

test('incomplete, conflicting, future and mismatched calculation batches are omitted', () => {
  assert.deepEqual(windPayments(takes, cash.slice(1), wind, now), [])
  assert.deepEqual(windPayments(takes, [...cash, { ...cash[0], totalCashflow: 10 }], wind, now), [])
  assert.deepEqual(
    windPayments([...takes, { ...takes[0], totalVolumeAccepted: -1 }], cash, wind, now),
    [],
  )
  assert.deepEqual(windPayments(takes, cash, wind, start + 40 * MINUTE), [])
  assert.deepEqual(
    windPayments(
      takes,
      cash.map((c) => ({ ...c, createdDateTime: iso(49) })),
      wind,
      now,
    ),
    [],
  )
  assert.deepEqual(
    windPayments(takes, [{ ...cash[0], totalCashflow: NaN }, ...cash.slice(1)], wind, now),
    [],
  )
  assert.deepEqual(
    windPayments([{ ...takes[0], totalVolumeAccepted: 3 }, ...takes.slice(1)], cash, wind, now),
    [],
  )
})

test('latest complete revision wins and a no-wind period remains a real zero', () => {
  const revised = takes.map((t) => ({ ...t, createdDateTime: iso(70) }))
  const paid = cash.map((c) => ({ ...c, createdDateTime: iso(70), totalCashflow: c.totalCashflow * 2 }))
  const result = windPayments([...revised, ...takes], [...paid, ...cash], wind, now)
  assert.equal(result.length, 1)
  assert.equal(result[0].received, 720.5)
  assert.equal(result[0].published, iso(70))
  assert.deepEqual(windPayments([...revised, ...takes], cash, wind, now), [primary])
  assert.deepEqual(windPayments(takes, cash, new Set(['OTHER']), now), [
    { time: iso(0), published: iso(48), sites: [], totalMw: 0, received: 0, returned: 0 },
  ])
})

const frames = Array.from({ length: 12 }, (_, i) => ({
  time: new Date(start + i * CYCLE).toISOString(),
  fuels: {},
  links: Object.fromEntries(cables.map((c, k) => [c.id, k === 0 ? i * 100 : k === 1 ? -250 : 0])),
}))
const second = { ...primary, time: iso(30), published: iso(78) }
test('a provisional wind half hour requires six complete cable readings and leaves the Scottish value unknown', () => {
  const d = compareReductions([], [], [primary, second], frames)
  assert.equal(d.events.length, 2)
  assert.equal(d.events[0].transfer, undefined)
  assert.equal(d.events[0].trade?.net, 0)
  assert.ok(d.events[0].provisional)
  assert.deepEqual(d.events[1].trade, { incoming: 850, outgoing: 250, net: 600 })
  assert.equal(compareReductions([], [], [primary], frames.slice(1)).events[0].trade, undefined)
  const broken = structuredClone(frames)
  delete broken[3].links.INTNED
  assert.equal(compareReductions([], [], [primary], broken).events[0].trade, undefined)
  assert.equal(flowMw(-1 / 6), '<1')
})
test('NESO cuts are preferred and only matching Elexon volumes get payments', () => {
  const record = {
    time: iso(0),
    totalMw: 160,
    sites: [{ code: 'EXAMPLE', name: 'Example Farm', mw: 160 }],
  }
  const d = compareReductions([record], [], [primary, second], frames)
  assert.equal(d.events.length, 2)
  assert.ok(!d.events[0].provisional)
  assert.equal(d.events[0].bid?.received, 360.25)
  assert.equal(d.events[1].sites[0].name, 'Example Farm')
  const mismatch = { ...record, totalMw: 175 }
  assert.equal(compareReductions([mismatch], [], [primary]).events[0].bid, undefined)
  assert.equal(
    compareReductions([{ ...record, sites: [{ ...record.sites[0], code: 'OTHER' }] }], [], [primary])
      .events[0].bid,
    undefined,
  )
})
test('the wind hour always compares the exact same 12 priced intervals and never substitutes another hour', () => {
  const prices = [
    { time: iso(0), value: 20 },
    { time: iso(30), value: 40 },
  ]
  const h = latestWindHour([primary, second], frames, prices)!
  assert.equal(h.received, 720.5)
  assert.equal(h.returned, 113.5)
  assert.equal(h.mwh, 160)
  assert.equal(h.trade!.imported, 550)
  assert.equal(h.trade!.imports, 19500)
  assert.ok(Math.abs(h.trade!.exported - 250) < 1e-8)
  assert.equal(h.lastCut, second.time)
  assert.equal(latestWindHour([primary, second], frames.slice(1), prices)?.trade, undefined)
  assert.equal(latestWindHour([primary, second], frames, prices.slice(1))?.trade, undefined)
  assert.equal(latestWindHour([primary, { ...second, time: iso(60) }], frames, prices), undefined)
})

test('daily bootstrap switches to period queries across the repeated British hour', async (t) => {
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const u = new URL(input)
    urls.push(u.pathname)
    if (u.pathname.endsWith('/reference/bmunits/all'))
      return Response.json([{ elexonBmUnit: 'T_EXAMPLE-1', fuelType: 'WIND' }])
    const volumes = u.pathname.includes('volumes')
    const current = u.pathname.endsWith('/2026-10-25') || u.pathname.endsWith('/2026-10-25/4')
    const period = u.pathname.endsWith('/4') ? 1 : 0
    return Response.json({
      metadata: { datasets: [volumes ? 'BOAV' : 'EBOCF'] },
      data: current
        ? [
            {
              ...row(1, period),
              ...(volumes ? { acceptanceId: 5, totalVolumeAccepted: -8 } : { totalCashflow: 23 }),
            },
          ]
        : [],
    })
  })
  const load = windBidLoader()
  const day = await load(new Date(iso(52)))
  assert.equal(day[0].time, iso(0))
  assert.equal(urls.length, 7)
  const expected = await load(new Date(iso(57)), day)
  assert.equal(urls.length, 7)
  const fresh = await load(new Date(iso(83)), expected)
  assert.equal(fresh.at(-1)?.time, iso(30))
  assert.equal(urls.length, 9)
  assert.ok(urls.at(-1)?.endsWith('/2026-10-25/4'))
})
