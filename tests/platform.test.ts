import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { type AddressInfo } from 'node:net'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { Feeds, mergeFrames, mergeMarket, nextDelay, validCache } from '../server/feeds.ts'
import { handler, staticSite } from '../server/http.ts'
import { HOUR, MINUTE, type Snapshot } from '../shared/snapshot.ts'
import type { GridFrame, MarketData } from '../shared/grid.ts'
import { cables } from '../shared/power.ts'

const midnight = Date.parse('2026-07-26T00:00:00Z')
const iso = (h: number) => new Date(midnight + h * HOUR).toISOString()
const frame = (h: number, mw = 1000): GridFrame => ({
  time: iso(h),
  fuels: { WIND: mw },
  links: Object.fromEntries(cables.map((c) => [c.id, 0])),
})
const baseline: MarketData = {
  demand: [{ time: iso(1), value: 30000 }],
  frequency: [{ time: iso(1), value: 50.1 }],
  price: [{ time: iso(1), value: -1 }],
  windForecast: [],
  demandForecast: [],
  warnings: [],
}
const actual = new Date().toISOString()

test('incremental revisions replace older frames and partial market failures keep the last good series', () => {
  const combined = mergeFrames([frame(-30), frame(-2), frame(-1)], [frame(-1, 500), frame(1)], midnight)
  assert.deepEqual(combined, [frame(-2), frame(-1, 500)])
  const next = mergeMarket(baseline, {
    ...baseline,
    demand: [],
    frequency: [],
    price: [{ time: iso(1.5), value: 0 }],
    warnings: [{ series: 'demand', message: 'Unavailable' }],
  })
  assert.equal(next.demand, baseline.demand)
  assert.equal(next.frequency, baseline.frequency)
  assert.equal(next.price[0].value, 0)
  assert.equal(next.warnings.length, 1)
  assert.throws(
    () => mergeMarket(baseline, { ...baseline, demand: [], frequency: [], price: [] }),
    /unavailable/,
  )
})
test('daily release check pre-empts regular polling without repeating after a restart', () => {
  const now = new Date(iso(8))
  const policy = { interval: 6 * HOUR, dailyAt: 8.5 * HOUR }
  assert.equal(nextDelay(now, undefined, policy), 0)
  assert.equal(nextDelay(now, iso(7.5), policy), HOUR / 2)
  assert.equal(nextDelay(new Date(iso(9)), iso(8.25), policy), 0)
  assert.equal(nextDelay(new Date(iso(9)), iso(8.5), policy), 5.5 * HOUR)
  assert.equal(nextDelay(now, 'invalid', policy), 0)
  assert.equal(nextDelay(now, iso(9), policy), 0)
})
test('cache accepts only the expected record shape and never an incomplete grid series', () => {
  const cached = (data: unknown) => ({ updated: actual, data })
  assert.ok(validCache('market', cached(baseline)))
  assert.ok(!validCache('market', cached({ ...baseline, price: 'error' })))
  assert.ok(validCache('grid', cached([frame(-1), frame(0)])))
  assert.ok(!validCache('grid', cached([frame(0), frame(-1)])))
  assert.ok(!validCache('grid', cached([{ ...frame(0), links: {} }])))
  assert.ok(!validCache('grid', cached([])))
  assert.ok(!validCache('grid', cached([null])))
  assert.ok(!validCache('wind', cached([{ time: actual, field: [], sites: [] }])))
  assert.ok(validCache('curtailment', cached([])))
  assert.ok(!validCache('solar', cached([{ time: actual, value: null }])))
})
test('snapshots survive process recreation and an upstream outage', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'voltz-feeds-'))
  const first = new Feeds(dir),
    second = new Feeds(dir)
  t.after(async () => {
    first.stop()
    second.stop()
    await rm(dir, { recursive: true, force: true })
  })
  const data = [{ time: actual, value: 321 }]
  await first.connect('solar', async () => data, { interval: HOUR })
  const file = path.join(dir, 'v1-solar.json')
  let cache = ''
  for (let i = 0; i < 100 && !cache; i++) {
    cache = await readFile(file, 'utf8').catch(() => '')
    if (!cache) await delay(5)
  }
  assert.deepEqual(JSON.parse(cache).data, data)
  first.stop()
  await writeFile(file, JSON.stringify({ updated: iso(0), data }))
  t.mock.method(console, 'warn', () => {})
  await second.connect(
    'solar',
    async () => {
      throw new Error('test outage')
    },
    { interval: HOUR },
  )
  assert.deepEqual(second.snapshot.feeds.solar?.data, data)
  for (let i = 0; i < 100 && !second.snapshot.failed.length; i++) await delay(5)
  assert.deepEqual(second.snapshot.failed, ['solar'])
  assert.deepEqual(second.snapshot.feeds.solar?.data, data)
  assert.equal(second.timers.size, 1)
  second.stop()
  assert.equal(second.timers.size, 0)
})
test('HTTP service distinguishes waiting, delayed and live status, compresses and revalidates', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'voltz-static-'))
  await writeFile(path.join(dir, 'index.html'), '<title>Voltz</title>')
  let data: Snapshot = { feeds: {}, failed: [] }
  const server = createServer(handler(() => data, await staticSite(dir)))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    server.closeAllConnections()
    await rm(dir, { recursive: true, force: true })
  })
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const health = async () => await (await fetch(url + '/healthz')).json()
  assert.equal((await health()).grid, 'waiting')
  const home = await fetch(url + '/')
  assert.match(home.headers.get('content-security-policy') ?? '', /connect-src 'self'/)
  assert.equal(await home.text(), '<title>Voltz</title>')
  assert.equal((await fetch(url + '/.env')).status, 404)
  assert.equal((await fetch(url + '/api/snapshot', { method: 'PUT' })).status, 405)
  data = {
    feeds: { grid: { updated: actual, data: Array.from({ length: 24 }, (_, i) => frame(i - 24)) } },
    failed: [],
  }
  assert.equal((await health()).grid, 'delayed')
  const initial = await fetch(url + '/api/snapshot')
  assert.equal(initial.headers.get('content-encoding'), 'gzip')
  assert.deepEqual(await initial.json(), data)
  const headers = { 'If-None-Match': initial.headers.get('etag')! }
  assert.equal((await fetch(url + '/api/snapshot', { headers })).status, 304)
  data = {
    feeds: {
      grid: {
        updated: actual,
        data: [{ ...frame(0), time: new Date(Date.now() - 10 * MINUTE).toISOString() }],
      },
    },
    failed: ['solar'],
  }
  const changed = await fetch(url + '/api/snapshot', { headers })
  assert.equal(changed.status, 200)
  assert.deepEqual(await changed.json(), data)
  assert.equal((await health()).grid, 'live')
  assert.deepEqual((await health()).failed, ['solar'])
  assert.equal(await (await fetch(url + '/api/snapshot', { method: 'HEAD' })).text(), '')
})

test('social tags use the configured origin and reject unsafe or ambiguous URLs', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'voltz-site-'))
  await writeFile(
    path.join(dir, 'index.html'),
    '<meta property="og:url" content="/" /><meta property="og:image" content="/voltz-preview.png" /><meta name="twitter:image" content="/voltz-preview.png" />',
  )
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const origin of [
    'file:///tmp',
    'javascript:alert(1)',
    'https://example.test/a',
    'https://user@example.test',
    'https://example.test/?x=1',
  ]) {
    await assert.rejects(staticSite(dir, origin))
  }
  const server = createServer(
    handler(() => ({ feeds: {}, failed: [] }), await staticSite(dir, 'https://example.test')),
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const result = await fetch('http://127.0.0.1:' + (server.address() as AddressInfo).port + '/', {
    headers: { 'X-Forwarded-Host': 'other.test' },
  })
  const html = await result.text()
  assert.ok(html.includes('property="og:url" content="https://example.test/"'))
  assert.equal(html.split('https://example.test/voltz-preview.png').length, 3)
})
