import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { compareReductions, farmLocations, reductionSites } from '../shared/reductions.ts'
import { transferCodes } from '../server/neso.ts'
import type { Station } from '../shared/stations.ts'
import { cables } from '../shared/power.ts'

test('the reductions map and the live map refer to the same set of cables', () => {
  assert.deepEqual(Object.values(transferCodes).sort(), cables.map((c) => c.id).sort())
})
test('observations match the exact UTC half hour, including the repeated local hour', () => {
  const times = ['00:00', '00:30', '01:00', '01:30', '02:00'].map((h) => '2026-10-25T' + h + ':00.000Z')
  const rows = times.map((time) => ({ time, totalMw: 19, sites: [] }))
  const observation = (i: number, flows?: number[]) => ({
    time: times[i],
    scottishTransfer: 200 * i,
    demand: 30000,
    englandWalesDemand: 28000,
    embeddedWind: 0,
    embeddedSolar: 0,
    links: flows ? Object.fromEntries(cables.map((c, j) => [c.id, flows[j] ?? 0])) : undefined,
  })
  const { events, matched, netImports, netExports } = compareReductions(rows, [
    observation(0, [1000, -100, 70]),
    observation(2, [-25, 12]),
    observation(3),
    observation(4, [100, -100]),
  ])
  assert.equal(matched, 3)
  assert.equal(netImports, 1)
  assert.equal(netExports, 1)
  assert.deepEqual(events[0].trade, { incoming: 1070, outgoing: 100, net: 970 })
  assert.equal(events[1].transfer, undefined)
  assert.equal(events[1].trade, undefined)
  assert.equal(events[2].transfer?.scottishTransfer, 400)
  assert.equal(events[2].trade?.net, -13)
  assert.equal(events[3].trade, undefined)
  assert.equal(events[4].trade?.net, 0)
})
test('wind reduction site IDs point to known wind farms. Ambiguous names stay unlocated', () => {
  const all: Station[] = JSON.parse(readFileSync('public/data/stations.json', 'utf8'))
  const sites = farmLocations(all)
  for (const [code, id] of Object.entries(reductionSites)) {
    assert.equal(sites.get(code)?.id, id)
    assert.ok(['wind', 'offshore'].includes(sites.get(code)!.fuel))
  }
  assert.equal(sites.get('MOWEO')?.name, 'Moray East')
  assert.equal(sites.get('BEATO')?.name, 'Beatrice')
  assert.equal(sites.has('CRYRW'), false)
  assert.equal(sites.has('DRAXX'), false)
  assert.equal(farmLocations([]).size, 0)
})
