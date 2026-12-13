import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { fetchCosts, fetchCurtailment, fetchTransfers } from '../server/neso.ts'

const TRANSFER_HEADER =
  'SETTLEMENT_DATE,SETTLEMENT_PERIOD,FORECAST_ACTUAL_INDICATOR,ND,ENGLAND_WALES_DEMAND,EMBEDDED_WIND_GENERATION,EMBEDDED_SOLAR_GENERATION,SCOTTISH_TRANSFER'
const WIND_HEADER = 'Date,Settlement_Period,Generator_Name,Generator_Full_Name,BOA_Volume'
const COST_HEADER =
  'SETT_DATE,SETT_PERIOD,Energy Imbalance,Frequency Control,Positive Reserve,Constraints,Negative Reserve,Other'

function mockFetch(t: TestContext, respond: (url: string) => Response) {
  return t.mock.method(
    globalThis,
    'fetch',
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      assert.ok(init?.signal instanceof AbortSignal)
      return respond(String(input))
    },
  )
}

function csv(header: string, ...rows: string[]): Response {
  return new Response(`\uFEFF${[header, ...rows].join('\r\n')}\r\n`)
}

test('Demand Data Update uses only recent complete actuals and handles the autumn clock change', async (t) => {
  mockFetch(t, (url) => {
    assert.match(url, /177f6fa4-ae49-4182-81ea-0c6b35f26ca6\/download\/demanddataupdate\.csv$/)
    return csv(
      TRANSFER_HEADER,
      '2026-10-22,48,A,30000,27200,200,0,500',
      '2026-10-23,1,A,31000,28200,200,0,650',
      '2026-10-25,3,A,32000,29200,200,0,800',
      '2026-10-25,5,A,33000,30200,220,0,-450',
      '25/10/2026,50,A,34000,31300,480,0,1925',
      '2026-10-25,51,A,35000,32000,500,0,1000',
      '2026-10-25,45,F,50000,47000,200,0,5000',
      '2026-10-25,46,A,26000,23500,530,,2100',
      '2026-10-26,1,F,0,0,680,0,0',
    )
  })

  const frames = await fetchTransfers(new Date('2026-10-26T12:00:00Z'))
  assert.deepEqual(
    frames.map((frame) => frame.time),
    [
      '2026-10-22T23:00:00.000Z',
      '2026-10-25T00:00:00.000Z',
      '2026-10-25T01:00:00.000Z',
      '2026-10-25T23:30:00.000Z',
    ],
  )
  assert.equal(frames[2].scottishTransfer, -450)
  assert.deepEqual(frames[3], {
    time: '2026-10-25T23:30:00.000Z',
    scottishTransfer: 1925,
    demand: 34000,
    englandWalesDemand: 31300,
    embeddedWind: 480,
    embeddedSolar: 0,
  })
})

test('the spring clock change has 46 half-hours and the next day starts at 23:00 UTC', async (t) => {
  mockFetch(t, () =>
    csv(
      TRANSFER_HEADER,
      '2026-03-29,3,A,30000,27500,200,0,850',
      '2026-03-29,46,A,30000,27500,200,0,850',
      '2026-03-29,47,A,30000,27500,200,0,850',
      '2026-03-30,1,A,30000,27500,200,0,850',
    ),
  )
  const frames = await fetchTransfers(new Date('2026-03-30T12:00:00Z'))
  assert.deepEqual(
    frames.map((frame) => frame.time),
    ['2026-03-29T01:00:00.000Z', '2026-03-29T22:30:00.000Z', '2026-03-29T23:00:00.000Z'],
  )
})

test('wind BOAs use the new financial-year resource and aggregate units by wind farm across rollover', async (t) => {
  const csvUrl =
    'https://api.neso.energy/dataset/wind-package/resource/new-resource/download/new-name.csv'
  const fetchMock = mockFetch(t, (url) => {
    if (url.endsWith('package_show?id=wind-bmu-boa-volumes')) {
      return Response.json({
        success: true,
        result: {
          resources: [
            { url: csvUrl, name: 'Wind BOA Volumes 2027/28' },
            { url: 'https://unrelated.example/dataset/outside/boa_data_2027_28.csv' },
          ],
        },
      })
    }
    if (url === csvUrl) {
      return csv(
        WIND_HEADER,
        '2027-04-01,2,FARM-1,"Sunrise, Offshore 1",-50.125',
        '2027-04-01,2,FARM-2,"Sunrise, Offshore 2",-29.875',
        '2027-04-01,2,FARM-3,"Sunrise, Offshore 3",6',
        '2027-04-01,2,COAST-1,Coast,-10.25',
        '2027-04-01,3,FARM-1,"Sunrise, Offshore 1",5',
        '2027-04-01,4,FARM-1,"Sunrise, Offshore 1",',
        '2027-04-01,5,FARM-1,"Sunrise, Offshore 1",0',
      )
    }
    assert.match(url, /45598dcd-ea9c-4911-95f2-7946c5f3b034\/download\/boa_data_2026_27\.csv$/)
    return csv(
      WIND_HEADER,
      '2027-03-29,48,FARM-1,"Sunrise, Offshore 1",-8',
      '2027-03-31,48,FARM-1,"Sunrise, Offshore 1",-12.5',
    )
  })

  const frames = await fetchCurtailment(new Date('2027-04-02T12:00:00Z'))
  assert.equal(fetchMock.mock.callCount(), 3)
  assert.deepEqual(frames, [
    {
      time: '2027-03-31T22:30:00.000Z',
      totalMw: 12.5,
      sites: [{ code: 'FARM', name: 'Sunrise, Offshore', mw: 12.5 }],
    },
    {
      time: '2027-03-31T23:30:00.000Z',
      totalMw: 90.25,
      sites: [
        { code: 'FARM', name: 'Sunrise, Offshore', mw: 80 },
        { code: 'COAST', name: 'Coast', mw: 10.25 },
      ],
    },
  ])
})

test('no recorded wind reduction returns no frames, with the pinned download available if metadata fails', async (t) => {
  mockFetch(t, (url) => {
    if (url.includes('/package_show?')) return new Response(null, { status: 503 })
    assert.match(url, /45598dcd-ea9c-4911-95f2-7946c5f3b034/)
    return csv(WIND_HEADER, '2026-12-10,15,WIND-1,Wind 1,3')
  })
  assert.deepEqual(await fetchCurtailment(new Date('2026-12-11T12:00:00Z')), [])
})

test('cost downloads retain signed GBP figures, require complete balancing days and keep boundary costs separate', async (t) => {
  mockFetch(t, (url) => {
    if (url.includes('/package_show?'))
      return Response.json({ success: true, result: { resources: [] } })
    if (url.includes('1d040751-f77f-4641-9130-d49f8cbfe54f')) {
      const completed = Array.from(
        { length: 50 },
        (_, index) => `2026-10-25,${index + 1},-10,2,3,200.115,4,0`,
      )
      const missing = Array.from(
        { length: 48 },
        (_, index) => `2026-10-26,${index + 1},-10,2,3,100,4,${index === 0 ? '' : '0'}`,
      )
      return csv(COST_HEADER, ...completed, ...missing, '2026-10-27,1,-1,0,0,0,0,0')
    }
    assert.match(url, /c730b788-4328-43dc-9f84-27fd3adeda59/)
    return csv(
      'Settlement Date,Constraint Group,Daily Cost (GBP)',
      '2026-09-25,ESTEX,999',
      '2026-10-25,ESTEX,0',
      '2026-10-25,SCOTEX,"2,132,332"',
      '2026-10-26,SEIMP,-12',
      '2026-10-26,SSHARN,',
    )
  })

  const { gbBalancing, thermalConstraints } = await fetchCosts(new Date('2026-10-28T12:00:00Z'))
  assert.deepEqual(gbBalancing, [
    { date: '2026-10-25', costGbp: 9955.75, components: [-500, 100, 150, 10005.75, 200, 0] },
  ])
  assert.deepEqual(thermalConstraints, [
    { date: '2026-10-25', boundary: 'ESTEX', costGbp: 0 },
    { date: '2026-10-25', boundary: 'SCOTEX', costGbp: 2132332 },
    { date: '2026-10-26', boundary: 'SEIMP', costGbp: -12 },
  ])
})

test('transfer actuals carry complete, signed cable sets only, independent of CSV order', async (t) => {
  const header =
    TRANSFER_HEADER +
    ',GREENLINK_FLOW,BRITNED_FLOW,IFA2_FLOW,IFA_FLOW,EAST_WEST_FLOW,NEMO_FLOW,MOYLE_FLOW,VIKING_FLOW,ELECLINK_FLOW,NSL_FLOW'
  mockFetch(t, () =>
    csv(
      header,
      '2026-12-13,15,A,23795,22303,2727,0,4312,-513,887,566,755,-82,931,-206,-270,155,-930',
      '2026-12-13,16,A,24321,23001,2727,0,4312,-513,887,566,755,-82,931,-206,-270,,-930',
      '2026-12-13,17,A,24321,23001,2727,0,4312,0,0,0,0,0,0,0,0,0,0',
      '2026-12-13,18,F,24321,23001,2727,0,4312,0,0,0,0,0,0,0,0,0,0',
    ),
  )
  const observations = await fetchTransfers(new Date('2026-12-13T23:59:59Z'))
  assert.equal(observations.length, 3)
  assert.deepEqual(observations[0].links, {
    INTFR: 755,
    INTIFA2: 566,
    INTNED: 887,
    INTIRL: -206,
    INTEW: -82,
    INTNEM: 931,
    INTNSL: -930,
    INTELEC: 155,
    INTVKL: -270,
    INTGRNL: -513,
  })
  assert.equal(observations[1].links, undefined)
  assert.equal(observations[1].scottishTransfer, 4312)
  assert.deepEqual(Object.values(observations[2].links!), Array(10).fill(0))
})
