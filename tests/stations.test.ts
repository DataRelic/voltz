import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { stationAttributions, stationSources } from '../shared/stations.ts'
import type { Station, StationFuel } from '../shared/stations.ts'

const json = readFileSync(new URL('../public/data/stations.json', import.meta.url), 'utf8')
const stations: Station[] = JSON.parse(json)
const byName = new Map(stations.map((station) => [station.name, station]))

test('the compact catalog contains all fuels and GB countries', () => {
  assert.ok(Array.isArray(stations))
  assert.ok(Buffer.byteLength(json) < 1_000_000)
  const minimumCounts: Record<StationFuel, number> = {
    wind: 400,
    offshore: 40,
    solar: 750,
    hydro: 45,
    storage: 4,
    biomass: 35,
    gas: 30,
    nuclear: 5,
  }
  const counts = new Map<StationFuel, number>()
  for (const station of stations) {
    counts.set(station.fuel, (counts.get(station.fuel) ?? 0) + 1)
  }
  assert.deepEqual(new Set(counts.keys()), new Set(Object.keys(minimumCounts)))
  for (const [fuel, count] of counts) {
    assert.ok(count >= minimumCounts[fuel], `${fuel} has only ${count} stations`)
  }
  assert.deepEqual(
    new Set(stations.map((station) => station.country)),
    new Set(['England', 'Wales', 'Scotland']),
  )
})

test('station records have unique IDs, plausible coordinates and known sources', () => {
  const ids = new Set<string>()
  const sites = new Set<string>()
  const bmPrefixes = new Set<string>()
  for (const { id, name, fuel, country, lat, lon, capacity, source, bmUnitPrefix } of stations) {
    assert.match(id, /^[a-z0-9-]+$/)
    assert.ok(name.length > 0 && name === name.trim(), id)
    assert.ok(!ids.has(id), `Duplicate ID ${id}`)
    ids.add(id)

    const site = JSON.stringify([name.toLowerCase(), fuel, country, lat, lon])
    assert.ok(!sites.has(site), `Duplicate site ${name}`)
    sites.add(site)

    assert.ok(Number.isFinite(lat) && lat >= 49.8 && lat <= 61, id)
    assert.ok(Number.isFinite(lon) && lon >= -8.7 && lon <= (fuel === 'offshore' ? 4 : 2), id)
    assert.ok(Number.isFinite(capacity) && capacity >= (fuel === 'gas' ? 100 : 5), id)
    assert.ok(capacity <= 2_700, id)
    assert.ok(Object.hasOwn(stationSources, source), `Unattributed station ${id}`)
    assert.equal(new URL(stationSources[source].url).protocol, 'https:')

    if (bmUnitPrefix) {
      assert.match(bmUnitPrefix, /^[A-Z0-9]+-$/)
      assert.ok(!bmPrefixes.has(bmUnitPrefix), `Duplicate BM unit prefix ${bmUnitPrefix}`)
      bmPrefixes.add(bmUnitPrefix)
    }
  }
  assert.ok(stationAttributions.some(({ text }) => text.includes('Elexon')))
})

test('major station pins, capacities and balancing prefixes are representative', () => {
  const samples = [
    {
      name: 'Moray East',
      fuel: 'offshore',
      country: 'Scotland',
      capacity: 950,
      lat: 58.19,
      lon: -2.72,
      bmUnitPrefix: 'MOWEO-',
    },
    {
      name: 'Hornsea 2',
      fuel: 'offshore',
      country: 'England',
      capacity: 1320,
      lat: 53.94,
      lon: 1.68,
      bmUnitPrefix: 'HOWBO-',
    },
    {
      name: 'Gwynt y Môr',
      fuel: 'offshore',
      country: 'Wales',
      capacity: 576,
      lat: 53.46,
      lon: -3.64,
      bmUnitPrefix: 'GYMRO-',
    },
    {
      name: 'Seagreen',
      fuel: 'offshore',
      country: 'Scotland',
      capacity: 1075,
      lat: 56.6,
      lon: -1.69,
      bmUnitPrefix: 'SGRWO-',
    },
    {
      name: 'Viking Wind Farm',
      fuel: 'wind',
      country: 'Scotland',
      capacity: 443,
      lat: 60.34,
      lon: -1.21,
      bmUnitPrefix: 'VKNGW-',
    },
    { name: 'Dinorwig', fuel: 'storage', country: 'Wales', capacity: 1728, lat: 53.12, lon: -4.11 },
    { name: 'Sizewell B', fuel: 'nuclear', country: 'England', capacity: 1198, lat: 52.21, lon: 1.62 },
    { name: 'Torness', fuel: 'nuclear', country: 'Scotland', capacity: 1200, lat: 55.97, lon: -2.41 },
    { name: 'Drax', fuel: 'biomass', country: 'England', capacity: 2580, lat: 53.74, lon: -0.99 },
    { name: 'Pembroke', fuel: 'gas', country: 'Wales', capacity: 2325, lat: 51.68, lon: -5.03 },
    { name: 'Sloy', fuel: 'hydro', country: 'Scotland', capacity: 152.5, lat: 56.25, lon: -4.71 },
    {
      name: 'Cleve Hill Solar Project',
      fuel: 'solar',
      country: 'England',
      capacity: 373,
      lat: 51.34,
      lon: 0.92,
    },
  ]
  for (const sample of samples) {
    const actual = byName.get(sample.name)
    assert.ok(actual, sample.name)
    assert.equal(actual.country, sample.country, sample.name)
    assert.equal(actual.fuel, sample.fuel, sample.name)
    assert.equal(actual.capacity, sample.capacity, sample.name)
    assert.equal(actual.bmUnitPrefix, sample.bmUnitPrefix, sample.name)
    assert.ok(Math.abs(actual.lat - sample.lat) < 0.05, `${sample.name} latitude: ${actual.lat}`)
    assert.ok(Math.abs(actual.lon - sample.lon) < 0.07, `${sample.name} longitude: ${actual.lon}`)
  }
})

test('known duplicates, retired stations and unfinished projects are absent', () => {
  const excludedIds = [
    'repd-2472',
    'repd-2485',
    'repd-3079',
    'repd-3301',
    'repd-3593',
    'repd-3645',
    'repd-4986',
    'repd-5523',
    'repd-6087',
    'repd-6659',
    'repd-17875',
  ]
  for (const id of excludedIds) {
    assert.ok(!stations.some((station) => station.id === id), id)
  }
  for (const name of ['Hunterston B', 'Ratcliffe-on-Soar', 'Sizewell C', 'Hinkley Point C']) {
    assert.ok(!byName.has(name), name)
  }
  assert.deepEqual(
    stations
      .filter((station) => station.fuel === 'storage')
      .map((station) => station.name)
      .sort(),
    ['Cruachan', 'Dinorwig', 'Ffestiniog', 'Foyers'],
  )
  assert.equal(byName.get('Coal Clough Wind Farm')?.capacity, 16)
  assert.equal(byName.get('Wilsom Farm')?.capacity, 11)
  assert.equal(byName.get('Race Bank')?.capacity, 573)
  assert.equal(byName.get('Black Law Wind Farm')?.capacity, 187.4)
  assert.notDeepEqual(
    [byName.get('Heysham 1')?.lat, byName.get('Heysham 1')?.lon],
    [byName.get('Heysham 2')?.lat, byName.get('Heysham 2')?.lon],
  )
})
