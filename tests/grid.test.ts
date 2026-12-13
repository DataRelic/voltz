import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchGrid, fetchMarket } from '../server/grid.ts'

const now = new Date('2026-12-13T21:13:00Z')
const fuelCodes = [
  'BIOMASS',
  'CCGT',
  'COAL',
  'INTELEC',
  'INTEW',
  'INTFR',
  'INTGRNL',
  'INTIFA2',
  'INTIRL',
  'INTNED',
  'INTNEM',
  'INTNSL',
  'INTVKL',
  'NPSHYD',
  'NUCLEAR',
  'OCGT',
  'OIL',
  'OTHER',
  'PS',
  'WIND',
]

function gridRows(time: string, publication: string, overrides: Record<string, number> = {}) {
  return fuelCodes.map((fuelType) => ({
    dataset: 'FUELINST',
    startTime: time,
    publishTime: publication,
    fuelType,
    generation: overrides[fuelType] ?? 10,
  }))
}

function point(time: string, value: number) {
  return { time: new Date(time).toISOString(), value }
}

function fixture(data: unknown[]) {
  return Response.json({ data })
}

test('FUELINST selects complete revisions and preserves signed values', async (t) => {
  const first = '2026-12-13T20:55:00Z'
  const second = '2026-12-13T21:00:00Z'
  const latest = '2026-12-13T21:05:00Z'
  const newer = '2026-12-13T21:11:00Z'
  const base = gridRows(latest, '2026-12-13T21:10:00Z', { PS: -125, INTFR: -512, INTNED: 42, COAL: 0 })
  const revision = gridRows(first, '2026-12-13T21:01:00Z', { WIND: 12 })
  const incompleteRevision = gridRows(latest, newer, { PS: 500 }).filter(
    (row) => row.fuelType !== 'INTVKL',
  )
  const conflictingRevision = gridRows(latest, '2026-12-13T21:12:00Z', { PS: 50 })
  const incompleteInterval = gridRows(second, latest).map((row) =>
    row.fuelType === 'INTVKL' ? { ...row, generation: null } : row,
  )
  const fetchMock = t.mock.method(globalThis, 'fetch', async (..._args: Parameters<typeof fetch>) =>
    fixture([
      ...conflictingRevision,
      { ...conflictingRevision[0], generation: 199 },
      ...incompleteRevision,
      ...gridRows('2026-12-13T21:10:00Z', '2026-12-13T21:12:00Z'),
      ...gridRows(latest, '2026-12-13T21:14:00Z', { PS: -900 }),
      ...gridRows(latest, newer, { PS: 800 }).map((row) => ({ ...row, dataset: 'WINDFOR' })),
      ...incompleteInterval,
      ...base,
      base[0],
      { ...base[0], fuelType: 'INTNEW', generation: -3 },
      { ...base[0], fuelType: 'constructor', generation: 20 },
      ...revision,
      ...gridRows(first, second, { WIND: 8 }),
      ...gridRows('2026-12-12T20:10:00Z', '2026-12-12T20:15:00Z'),
      {},
      null,
    ]),
  )

  const frames = await fetchGrid(now)
  const [older, current] = frames
  assert.deepEqual(
    frames.map(({ time }) => time),
    [point(first, 0).time, point(latest, 0).time],
  )
  assert.equal(older?.fuels.WIND, 12)
  assert.equal(current?.fuels.PS, -125)
  assert.equal(current?.fuels.COAL, 0)
  assert.equal(current?.links.INTFR, -512)
  assert.equal(current?.links.INTNED, 42)
  assert.equal(current?.links.INTNEW, -3)
  assert.equal(Object.keys(current?.fuels ?? {}).length, 10)
  assert.equal(Object.keys(current?.links ?? {}).length, 11)

  assert.equal(fetchMock.mock.callCount(), 1)
  const [input, init] = fetchMock.mock.calls[0]!.arguments
  const url = new URL(String(input))
  assert.equal(url.origin + url.pathname, 'https://data.elexon.co.uk/bmrs/api/v1/datasets/FUELINST')
  assert.equal(url.searchParams.get('publishDateTimeFrom'), '2026-12-12T20:13:00.000Z')
  assert.equal(url.searchParams.get('publishDateTimeTo'), now.toISOString())
  assert.ok(init?.signal instanceof AbortSignal)
})

test('FUELINST rejects stale and missing complete frames', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    fixture(gridRows('2026-12-13T20:50:00Z', '2026-12-13T20:55:00Z')),
  )
  await assert.rejects(() => fetchGrid(now), /newest complete FUELINST frame is stale/)

  fetchMock.mock.mockImplementation(async () =>
    fixture(gridRows('2026-12-13T21:00:00Z', '2026-12-13T21:05:00Z').slice(1)),
  )
  await assert.rejects(() => fetchGrid(now), /no complete five-minute frames/)

  fetchMock.mock.mockImplementation(async () => Response.json({ data: {} }))
  await assert.rejects(() => fetchGrid(now), /invalid data envelope/)
})

test('market fetch filters windows, selects sources and reports independent failures', async (t) => {
  const indo = (startTime: string, demand: unknown, publishTime = '2026-12-13T21:00:00Z') => ({
    dataset: 'INDO',
    startTime,
    publishTime,
    demand,
  })
  const mid = (startTime: string, price: unknown, volume: unknown, dataProvider = 'APXMIDP') => ({
    startTime,
    dataProvider,
    price,
    volume,
  })
  const demandForecast = (
    startTime: string,
    nationalDemand: number,
    publishTime = '2026-12-13T20:30:00Z',
  ) => ({ startTime, boundary: 'N', nationalDemand, transmissionSystemDemand: 49000, publishTime })

  const fetchMock = t.mock.method(globalThis, 'fetch', async (...[input]: Parameters<typeof fetch>) => {
    const url = new URL(String(input))
    switch (url.pathname) {
      case '/bmrs/api/v1/datasets/INDO':
        return fixture([
          indo('2026-12-13T20:30:00Z', 32000),
          indo('2026-12-13T20:00:00Z', 33000, '2026-12-13T20:30:00Z'),
          indo('2026-12-13T20:30:00Z', 32100, '2026-12-13T21:10:00Z'),
          indo('2026-12-13T20:30:00Z', 50000, '2026-12-13T21:14:00Z'),
          indo('2026-12-13T21:00:00Z', 51000),
          indo('2026-12-13T19:30:00Z', null),
        ])
      case '/bmrs/api/v1/datasets/MID':
        return fixture([
          mid('2026-12-13T21:00:00Z', -13.35, 83),
          mid('2026-12-13T21:00:00Z', -13.35, 83),
          mid('2026-12-13T20:30:00Z', 0, 100),
          mid('2026-12-13T20:00:00Z', 0, 0),
          mid('2026-12-13T20:00:00Z', 500, 100, 'N2EXMIDP'),
          mid('2026-12-13T19:30:00Z', 120, 10),
          mid('2026-12-13T19:30:00Z', 130, 10),
          mid('2026-12-13T21:30:00Z', 200, 39),
          mid('2026-12-12T20:00:00Z', 34, 30),
        ])
      case '/bmrs/api/v1/system/frequency':
        return fixture([
          { measurementTime: '2026-12-13T21:11:45Z', frequency: 49.982 },
          { measurementTime: '2026-12-13T21:07:45Z', frequency: 50.02 },
          { measurementTime: '2026-12-13T21:09:45Z' },
          { measurementTime: '2026-12-13T21:02:45Z', frequency: 50.1 },
          { measurementTime: '2026-12-13T21:13:45Z', frequency: 50.3 },
        ])
      case '/bmrs/api/v1/forecast/demand/day-ahead/latest':
        return fixture([
          demandForecast('2026-12-13T21:30:00Z', 30000),
          demandForecast('2026-12-13T21:30:00Z', 30100, '2026-12-13T21:09:00Z'),
          demandForecast('2026-12-13T21:30:00Z', 29000, '2026-12-13T21:15:00Z'),
          demandForecast('2026-12-13T21:00:00Z', 31000),
          demandForecast('2026-12-14T21:30:00Z', 33000),
          { ...demandForecast('2026-12-13T22:00:00Z', 100), boundary: 'Z1' },
        ])
      case '/bmrs/api/v1/forecast/generation/wind/latest':
        return new Response(null, { status: 503 })
      default:
        throw new Error(`Unexpected endpoint ${url.pathname}`)
    }
  })

  const result = await fetchMarket(now)
  assert.deepEqual(result, {
    demand: [point('2026-12-13T20:00:00Z', 33000), point('2026-12-13T20:30:00Z', 32100)],
    price: [point('2026-12-13T20:30:00Z', 0), point('2026-12-13T21:00:00Z', -13.35)],
    frequency: [point('2026-12-13T21:07:45Z', 50.02), point('2026-12-13T21:11:45Z', 49.982)],
    demandForecast: [point('2026-12-13T21:30:00Z', 30100)],
    windForecast: [],
    warnings: [
      { series: 'windForecast', message: '/forecast/generation/wind/latest returned HTTP 503' },
    ],
  })
  assert.equal(fetchMock.mock.callCount(), 5)
  const urls = fetchMock.mock.calls.map(({ arguments: [input, init] }) => {
    assert.ok(init?.signal instanceof AbortSignal)
    return new URL(String(input))
  })
  const demand = urls.find((url) => url.pathname.endsWith('/INDO'))
  const price = urls.find((url) => url.pathname.endsWith('/MID'))
  const frequency = urls.find((url) => url.pathname.endsWith('/frequency'))
  const wind = urls.find((url) => url.pathname.endsWith('/wind/latest'))
  assert.equal(demand?.searchParams.get('publishDateTimeFrom'), '2026-12-12T20:13:00.000Z')
  assert.equal(price?.searchParams.get('from'), '2026-12-12T20:13:00.000Z')
  assert.equal(price?.searchParams.get('dataProviders'), 'APXMIDP')
  assert.equal(frequency?.searchParams.get('from'), '2026-12-13T21:03:00.000Z')
  assert.equal(wind?.searchParams.get('to'), '2026-12-14T21:13:00.000Z')
})

test('market returns forecast values alongside stale, empty and malformed series warnings', async (t) => {
  t.mock.method(globalThis, 'fetch', async (...[input]: Parameters<typeof fetch>) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/frequency')) {
      return fixture([{ measurementTime: '2026-12-13T21:04:00Z', frequency: 50.001 }])
    }
    if (url.pathname.endsWith('/wind/latest')) {
      return fixture([
        { startTime: '2026-12-13T22:00:00Z', publishTime: '2026-12-13T18:30:00Z', generation: 18010 },
        { startTime: '2026-12-14T00:00:00Z', publishTime: '2026-12-13T18:30:00Z', generation: null },
        { startTime: '2026-12-14T22:00:00Z', publishTime: '2026-12-13T18:30:00Z', generation: 19010 },
      ])
    }
    if (url.pathname.endsWith('/INDO')) return Response.json({ invalid: [] })
    return fixture([])
  })

  const result = await fetchMarket(now)
  assert.deepEqual(result.windForecast, [point('2026-12-13T22:00:00Z', 18010)])
  assert.deepEqual(
    result.warnings.map(({ series }) => series),
    ['demand', 'price', 'frequency', 'demandForecast'],
  )
  assert.match(
    result.warnings.find(({ series }) => series === 'demand')!.message,
    /invalid data envelope/,
  )
  assert.match(result.warnings.find(({ series }) => series === 'frequency')!.message, /stale/)
  assert.deepEqual(result.frequency, [])
})
