import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchEuropean,
  fetchIntensity,
  fetchSolar,
  fetchWeather,
  RateLimit,
} from '../server/context.ts'
import { fetchNetworkCosts } from '../server/neso.ts'
import { weatherInterval, weatherRetryFloor } from '../server/feeds.ts'
import {
  regionCodes,
  weatherSites,
  windLatitudes,
  windLongitudes,
  type WindReading,
} from '../shared/context.ts'
import { windSampler } from '../src/map/wind.ts'
import { HOUR } from '../shared/snapshot.ts'
import { home, viewport, zoomAt } from '../src/map/camera.ts'

const now = new Date('2026-12-13T21:24:30Z')
const hour = Date.parse('2026-12-13T21:00:00Z')
const iso = (delta: number) => new Date(hour + delta * HOUR).toISOString()
const cc = 'CC BY 4.0 from Bundesnetzagentur | SMARD.de'

test('European prices enforce licence, zone, currency, interval, and freshness', async (t) => {
  const series = {
    bidding_zone: 'NO2',
    unit: 'EUR / MWh',
    interval_minutes: 15,
    license: cc,
    data: [
      { timestamp: iso(-0.25), values: { day_ahead_price: -10 } },
      { timestamp: iso(0), values: { day_ahead_price: null } },
      { timestamp: iso(0.25), values: { day_ahead_price: 0 } },
    ],
  }
  let body: unknown = series
  t.mock.method(globalThis, 'fetch', async () => Response.json(body))
  const result = await fetchEuropean('NO2', now)
  assert.deepEqual(
    result.prices.map((p) => p.value),
    [-10, 0],
  )
  for (const override of [
    { license: 'No redistribution' },
    { bidding_zone: 'DK1' },
    { unit: 'GBP / MWh' },
    { interval_minutes: 45 },
    { data: [] },
  ]) {
    body = { ...series, ...override }
    await assert.rejects(fetchEuropean('NO2', now))
  }
  assert.equal(new RateLimit('150').afterMs, 150_000)
  assert.equal(new RateLimit('5').afterMs, 60_000)
})

test('PV_Live uses labelled columns and converts UTC interval ends to starts', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      meta: ['generation_mw', 'extra', 'datetime_gmt'],
      data: [
        [84, 0, iso(1)],
        [0, 0, iso(0)],
        [null, 0, iso(-0.5)],
        [42, 0, iso(-1)],
        [-10, 0, iso(-1.5)],
      ],
    }),
  )
  assert.deepEqual(await fetchSolar(now), [
    { time: iso(-1.5), value: 42 },
    { time: iso(-0.5), value: 0 },
  ])
})
test('regional mixes reject invalid totals and retain zero carbon intensity', async (t) => {
  const regions = Array.from({ length: 18 }, (_, index) => ({
    regionid: index + 1,
    intensity: { forecast: index },
    generationmix: [
      { fuel: 'wind', perc: 78.5 },
      { fuel: 'gas', perc: index === 4 ? 0 : 21.5 },
    ],
  }))
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: [{ from: iso(0), to: iso(0.5), regions }] }),
  )
  const [read] = await fetchIntensity(now)
  assert.equal(read.districts._P?.intensity, 0)
  assert.equal(read.districts._M, undefined)
  assert.equal(read.districts._K?.intensity, 6)
  assert.equal(read.nations.Scotland?.intensity, 15)
  assert.equal(read.nations.Wales?.intensity, 16)
  assert.equal(read.nations.England?.intensity, 14)
  assert.equal(read.nations.GB?.intensity, 17)
  assert.equal(Object.keys(read.districts).length, regionCodes.length - 1)
})
test('weather matches the 7 sites and 63 field points, excludes invalid hours', async (t) => {
  const points = [
    ...weatherSites,
    ...windLatitudes.flatMap((lat) => windLongitudes.map((lon) => ({ lat, lon }))),
  ]
  const data = points.map(({ lat, lon }, i) => ({
    longitude: lon,
    latitude: lat,
    hourly_units: { wind_speed_120m: 'mp/h' },
    hourly: {
      time: Array.from({ length: 26 }, (_, j) => (hour + j * HOUR) / 1000),
      wind_speed_120m: Array(26).fill(10 + i / 10),
      wind_direction_120m: Array(26).fill(90),
    },
  }))
  data[67].hourly.wind_direction_120m[2] = null
  const requests: URL[] = []
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    requests.push(new URL(input))
    return Response.json(data)
  })
  const rows = await fetchWeather()
  assert.equal(requests.length, 1)
  const url = requests[0]
  assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast')
  const params = url.searchParams
  assert.equal(params.get('latitude'), points.map((p) => p.lat).join(','))
  assert.equal(params.get('longitude'), points.map((p) => p.lon).join(','))
  assert.equal(params.get('hourly'), 'wind_speed_120m,wind_direction_120m')
  assert.equal(params.get('past_hours'), '26')
  assert.equal(params.get('forecast_hours'), '32')
  assert.equal(params.size, 7)
  // One call per coordinate with these variables and this time range.
  const normal = (points.length * 24 * HOUR) / weatherInterval
  const twoInstances = 2 * points.length
  const perHour = (twoInstances * HOUR) / weatherRetryFloor
  assert.equal(normal, 1680)
  assert.equal(perHour * 24, 6720)
  assert.ok(twoInstances < 600 && perHour < 5000 && perHour * 24 < 10000 && perHour * 24 * 31 < 300000)
  assert.equal(rows.length, 25)
  assert.equal(rows[2].time, iso(3))
  assert.equal(rows[0].sites.length, 7)
  assert.equal(rows[0].field.length, 63)
  assert.deepEqual(rows[0].field[0], [10.7, 90])
  data[2].latitude = 0
  await assert.rejects(fetchWeather(), /Invalid weather grid point/)
})
test('wind flows downwind and interpolates across north without reversing direction', () => {
  const north = Array.from({ length: 63 }, (_, i): WindReading => [20, i % 2 ? 359 : 1])
  const sample = windSampler(north)
  const [x, y] = sample(0, 54.25)!
  assert.ok(Math.abs(x) < 0.1 && y > 19.9)
  const [west] = windSampler(Array(63).fill([25, 90]))(0, 53)!
  assert.ok(west < -24.9)
  assert.equal(sample(-22, 47), undefined)
})
test('zoom remains anchored at the pointer', () => {
  const size = { width: 872, height: 630 }
  const a = viewport(size, 'Flows', home('Flows'))
  const from = a.xy([-2.81, 54.9])
  const to = viewport(size, 'Flows', zoomAt(a, 1.55, from)).xy([-2.81, 54.9])
  assert.ok(Math.hypot(from[0] - to[0], from[1] - to[1]) < 0.00001)
})

test('GB constraints use cost columns only, with missing days left absent', async (t) => {
  const data = [
    'Date,Reducing largest loss cost,Increasing system inertia cost,Voltage constraints cost,Thermal constraints cost,Thermal constraints volume',
    '2026-12-06,0,25,-105,1000,-1000000',
    '2026-12-07,0,5,,100,100',
    '2026-12-13,1,1,1,1,0',
  ]
  t.mock.method(globalThis, 'fetch', async (input: URL | string | Request) => {
    if (String(input).includes('package_show'))
      return Response.json({ success: true, result: { resources: [] } })
    return new Response(data.join('\n'))
  })
  assert.deepEqual(await fetchNetworkCosts(now), [
    { date: '2026-12-06', largestLoss: 0, inertia: 25, voltage: -105, thermal: 1000, costGbp: 920 },
  ])
})
