import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { handler } from '../server/http.ts'
import { createMonitor } from '../server/monitor.ts'
import { euroZones, type EuropeanPrices } from '../shared/context.ts'
import { assessMonitoring, type CheckId, type MonitoringReport } from '../shared/monitor.ts'
import { HOUR, MINUTE, type Snapshot } from '../shared/snapshot.ts'

const now = Date.parse('2026-07-26T14:00:00Z')
const at = (hours: number) => new Date(now + hours * HOUR).toISOString()
const point = (hours: number) => ({ time: at(hours), value: 0 })
const feed = <T>(data: T, updated = at(0)) => ({ updated, data })
const caps = [{ start: '2026-07-01', end: '2026-09-30' }]

function fixture(): Snapshot {
  const state: Snapshot = {
    failed: [],
    feeds: {
      grid: feed([{ time: at(-1 / 6), fuels: { WIND: 0 }, links: {} }]),
      market: feed({
        demand: [point(-1.5)],
        price: [point(-1)],
        frequency: [point(-1 / 60)],
        demandForecast: [point(0.5), point(10)],
        windForecast: [point(1), point(12)],
        warnings: [],
      }),
      solar: feed([point(-1)]),
      plans: feed([
        { time: at(-0.5), mw: {} },
        { time: at(0.5), mw: {} },
      ]),
      regions: feed([
        { time: at(0), nations: {}, districts: {} },
        { time: at(10), nations: {}, districts: {} },
      ]),
      wind: feed([
        { time: at(0), sites: [], field: [] },
        { time: at(12), sites: [], field: [] },
      ]),
      transfers: feed([
        {
          time: at(-32),
          scottishTransfer: 0,
          demand: 0,
          englandWalesDemand: 0,
          embeddedSolar: 0,
          embeddedWind: 0,
        },
      ]),
      curtailment: feed([]),
      windBids: feed([
        { time: at(-74 / 60), published: at(-0.15), received: 0, returned: 0, totalMw: 0, sites: [] },
      ]),
      balancing: feed([{ date: '2026-07-18', components: [], costGbp: 0 }]),
      network: feed([
        { date: '2026-07-18', largestLoss: 0, inertia: 0, voltage: 0, thermal: 0, costGbp: 0 },
      ]),
      constraints: feed([{ date: '2026-07-18', boundary: 'SCOTEX', costGbp: 0 }]),
    },
  }
  for (const zone of euroZones) {
    state.feeds[zone] = feed<EuropeanPrices>({
      zone,
      interval: 60,
      prices: [point(-1), point(12)],
      licence: 'CC BY 4.0',
    })
  }
  return state
}

const assess = (state: Snapshot, time = now, startedAt?: number) =>
  assessMonitoring(state, { now: time, startedAt, caps })

function check(report: MonitoringReport, id: CheckId) {
  const found = report.checks.find((entry) => entry.id === id)
  assert.ok(found, `Missing check ${id}`)
  return found
}

function issues(report: MonitoringReport, id: CheckId) {
  return check(report, id).issues.map(({ code, severity }) => [code, severity])
}

test('current readings, normal publication lag and valid empty curtailment report ready', () => {
  const report = assess(fixture())
  assert.equal(report.status, 'ok')
  assert.equal(report.ready, true)
  assert.equal(report.checks.length, 23)
  assert.equal(check(report, 'plans').dataAt, at(-0.5))
  assert.equal(check(report, 'FR').dataAt, at(-1))
  assert.equal(check(report, 'balancing').dataAt, '2026-07-18')
  assert.equal(check(report, 'market.windForecast').coverageUntil, at(13))
})

test('startup treats the grid and staggered price zones independently', () => {
  const empty: Snapshot = { feeds: {}, failed: [] }
  assert.equal(assess(empty, now, now).status, 'starting')
  assert.equal(assess(empty, now, now).ready, false)
  assert.deepEqual(issues(assess(empty, now + MINUTE, now), 'grid'), [['missing-feed', 'critical']])
  const warm = fixture()
  delete warm.feeds.NL
  const startup = assess(warm, now, now - 4 * MINUTE)
  assert.equal(startup.ready, true)
  assert.equal(startup.status, 'starting')
  assert.deepEqual(issues(startup, 'NL'), [['awaiting-feed', 'starting']])
  assert.deepEqual(issues(assess(warm, now, now - 5 * MINUTE), 'NL'), [['missing-feed', 'warning']])
  assert.deepEqual(issues(assess(warm, now, now - 18 * HOUR), 'NL'), [['missing-feed', 'critical']])
})

test('grid observation age and collector failures are independent and escalate', () => {
  const state = fixture()
  const grid = state.feeds.grid!
  state.failed = ['grid']
  const warning = assess(state)
  assert.equal(warning.ready, true)
  assert.deepEqual(issues(warning, 'grid'), [['feed-failed', 'warning']])
  grid.data[0].time = at(-20 / 60)
  assert.deepEqual(issues(assess(state), 'grid'), [
    ['feed-failed', 'warning'],
    ['data-delayed', 'warning'],
  ])
  grid.data[0].time = at(-45 / 60)
  const critical = assess(state)
  assert.equal(critical.ready, false)
  assert.equal(check(critical, 'grid').updatedAt, at(0))
  assert.deepEqual(issues(critical, 'grid'), [
    ['feed-failed', 'warning'],
    ['data-delayed', 'critical'],
  ])
  grid.data[0].time = at(1)
  assert.deepEqual(issues(assess(state), 'grid'), [
    ['feed-failed', 'warning'],
    ['missing-data', 'critical'],
  ])
})

test('retained market series show individual failures without exposing provider messages', () => {
  const data = fixture()
  const market = data.feeds.market!.data
  market.warnings = [{ series: 'frequency', message: 'raw provider detail' }]
  let report = assess(data)
  assert.equal(report.ready, true)
  assert.deepEqual(issues(report, 'market'), [])
  assert.deepEqual(issues(report, 'market.frequency'), [['series-failed', 'warning']])
  assert.equal(check(report, 'market.frequency').dataAt, at(-1 / 60))
  assert.equal(JSON.stringify(report).includes(market.warnings[0].message), false)
  market.frequency = [point(-15 / 60)]
  market.windForecast = [point(-1), point(50)]
  market.demandForecast = [point(0.5)]
  report = assess(data)
  assert.deepEqual(issues(report, 'market.frequency'), [
    ['series-failed', 'warning'],
    ['data-delayed', 'critical'],
  ])
  assert.deepEqual(issues(report, 'market.windForecast'), [['coverage-ending', 'critical']])
  assert.deepEqual(issues(report, 'market.demandForecast'), [['coverage-ending', 'warning']])
  assert.deepEqual(issues(report, 'market.demand'), [])
})

test('weekly and daily publications have their own age limits while empty reductions follow refresh cadence', () => {
  const state = fixture()
  state.feeds.balancing!.data[0].date = '2026-07-16'
  state.feeds.network!.data[0].date = '2026-07-09'
  state.feeds.transfers!.data[0].time = at(-36)
  state.feeds.curtailment!.updated = at(-18)
  state.feeds.solar!.data = [point(-3)]
  const report = assess(state)
  assert.deepEqual(issues(report, 'balancing'), [['data-delayed', 'warning']])
  assert.deepEqual(issues(report, 'network'), [['data-delayed', 'critical']])
  assert.deepEqual(issues(report, 'constraints'), [])
  assert.deepEqual(issues(report, 'transfers'), [['data-delayed', 'warning']])
  assert.deepEqual(issues(report, 'curtailment'), [['refresh-overdue', 'warning']])
  assert.deepEqual(issues(report, 'solar'), [['data-delayed', 'critical']])
})

test('Ofgem uses contiguous bundled coverage and expires at midnight after the last British day', () => {
  const state = fixture()
  const rates = (time: string, periods = caps) =>
    check(
      assessMonitoring(state, {
        now: Date.parse(time),
        caps: periods,
      }),
      'ofgem',
    )
  assert.equal(rates('2026-08-31T22:59:59Z').status, 'ok')
  assert.equal(rates('2026-08-31T23:00:00Z').status, 'warning')
  assert.equal(rates('2026-09-30T22:59:59Z').status, 'warning')
  assert.equal(rates('2026-09-30T23:00:00Z').status, 'critical')
  assert.equal(rates('2026-09-30T23:00:00Z').ratesExpireAt, '2026-09-30T23:00:00.000Z')
  const autumn = { start: '2026-10-01', end: '2026-12-31' }
  assert.equal(rates('2026-09-30T23:00:00Z', [autumn, ...caps]).status, 'ok')
  assert.equal(rates('2026-09-30T23:00:00Z', [autumn, ...caps]).ratesThrough, autumn.end)
  assert.equal(rates('2026-12-31T23:59:59Z', [autumn]).status, 'warning')
  assert.equal(rates('2027-01-01T00:00:00Z', [autumn]).status, 'critical')
  assert.equal(
    rates('2026-09-30T23:00:00Z', [...caps, { ...autumn, start: '2026-10-02' }]).status,
    'critical',
  )
  assert.equal(rates('2026-07-01T00:00:00Z', []).status, 'critical')
})

test('in-process samples log onset, age escalation and recovery once per transition', () => {
  let clock = now
  let state = fixture()
  const transitions: string[] = []
  const monitor = createMonitor(() => state, {
    now: () => clock,
    emit: (entry, timestamp, prior) => {
      assert.equal(timestamp, new Date(clock).toISOString())
      if (entry.id === 'grid') transitions.push(`${prior?.status} -> ${entry.status}`)
    },
  })
  monitor.sample()
  state.failed = ['grid']
  monitor.read()
  assert.deepEqual(transitions, [])
  monitor.sample()
  monitor.sample()
  clock += 16 * MINUTE
  monitor.sample()
  monitor.sample()
  state = fixture()
  clock = now
  monitor.sample()
  assert.deepEqual(transitions, ['ok -> warning', 'warning -> critical', 'critical -> ok'])
})

test('readiness is read-only and liveness stays available with a stale grid', async (t) => {
  let data: Snapshot = { feeds: {}, failed: [] }
  let clock = now
  const monitor = createMonitor(() => data, { now: () => clock })
  const server = createServer(
    handler(
      () => data,
      (_req, res) => res.end('site'),
      monitor.read,
    ),
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const url = `http://127.0.0.1:${address.port}`
  const starting = await fetch(url + '/readyz')
  assert.equal(starting.status, 503)
  assert.equal(starting.headers.get('cache-control'), 'no-store')
  assert.match(starting.headers.get('content-type') ?? '', /^application\/json/)
  assert.equal((await starting.json()).status, 'starting')
  data = fixture()
  const healthy = await fetch(url + '/readyz?probe=1')
  assert.equal(healthy.status, 200)
  assert.equal((await healthy.json()).ready, true)
  data.failed = ['grid']
  const degraded = await fetch(url + '/readyz')
  assert.equal(degraded.status, 200)
  assert.equal((await degraded.json()).status, 'warning')
  clock += 45 * MINUTE
  const head = await fetch(url + '/readyz', { method: 'HEAD' })
  assert.equal(head.status, 503)
  assert.equal(await head.text(), '')
  const method = await fetch(url + '/readyz', { method: 'POST' })
  assert.equal(method.status, 405)
  assert.equal(method.headers.get('allow'), 'GET, HEAD')
  const saved = '2024-01-01T00:00:00.000Z'
  data.feeds.grid!.data[0].time = saved
  const liveness = await fetch(url + '/healthz')
  assert.equal(liveness.status, 200)
  assert.deepEqual(await liveness.json(), {
    ok: true,
    grid: 'delayed',
    asOf: saved,
    sources: 17,
    failed: ['grid'],
  })
})
