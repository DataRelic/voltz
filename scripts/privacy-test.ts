import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { chromium, firefox, webkit } from 'playwright-core'
import { handler, staticSite } from '../server/http.ts'
import { typicalUsage } from '../shared/bills.ts'
import { cables } from '../shared/power.ts'
import type { Snapshot } from '../shared/snapshot.ts'

// Isolate every test from real visitors, collectors, clipboard and browser profiles.
const engine = process.argv[2] ?? 'chromium'
if (engine !== 'chromium' && engine !== 'firefox' && engine !== 'webkit')
  throw new Error('Choose chromium, firefox or webkit.')
const time = '2026-12-14T12:00:00Z'
const links = Object.fromEntries(cables.map((c) => [c.id, 0]))
const snapshot: Snapshot = {
  feeds: { grid: { updated: time, data: [{ time, fuels: { WIND: 12000 }, links }] } },
  failed: [],
}
const serve = handler(() => snapshot, await staticSite('dist'))
const errors: string[] = []
const calls = new Set<string>()
const server = createServer((req, res) => {
  const path = req.url ?? ''
  if (/synthetic-search|\b(7813|24681|London)\b/i.test(path + ' ' + JSON.stringify(req.headers)))
    errors.push('Household details or a search reached the server')
  if (path.startsWith('/api/') || path.endsWith('.json')) {
    calls.add(path)
    if (req.headers.cookie || req.headers.referer || req.headers.authorization)
      errors.push('Unexpected request credentials or referrer on ' + path)
  }
  serve(req, res)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
const browser = await { chromium, firefox, webkit }[engine].launch()
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    storageState: {
      cookies: [],
      origins: [
        {
          origin,
          localStorage: [
            { name: 'voltz-tour', value: 'off' },
            { name: 'voltz-motion', value: 'off' },
            { name: 'other-app', value: 'unchanged' },
          ],
        },
      ],
    },
  })
  // Existing cookies on a shared origin shouldn't accompany JSON requests.
  await context.addCookies([{ name: 'other-app', value: 'unchanged', url: origin }])
  context.setDefaultTimeout(7500)
  await context.route('**/*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (
      url.origin !== origin ||
      req.method() !== 'GET' ||
      req.postData() ||
      (url.search && !(url.pathname === '/' && url.search === '?utm_source=sample'))
    ) {
      errors.push('Unexpected network request ' + url.pathname)
      return route.abort()
    }
    return route.continue()
  })
  context.on('page', (p) => {
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('websocket', () => errors.push('Unexpected WebSocket'))
  })
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date(time))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const kWh = page.locator('#kwh')
  const gas = page.getByLabel('Include mains gas')
  const reset = button('Reset bill')
  const refresh = () =>
    Promise.all([
      page.waitForResponse(origin + '/api/snapshot'),
      page.evaluate(() => window.dispatchEvent(new Event('online'))),
    ])
  const defaultBill = async () => {
    assert.equal(await kWh.inputValue(), String(typicalUsage.electricity))
    assert.ok(!(await gas.isChecked()))
    assert.equal(await button('GB average rates').getAttribute('aria-pressed'), 'true')
    assert.equal(await reset.count(), 0)
  }
  const checkStorage = async () => {
    const state = await context.storageState()
    assert.deepEqual(
      state.cookies.map((c) => [c.name, c.value]),
      [['other-app', 'unchanged']],
    )
    assert.deepEqual(
      state.origins.flatMap((o) => o.localStorage),
      [{ name: 'other-app', value: 'unchanged' }],
    )
    assert.deepEqual(await page.evaluate(() => indexedDB.databases()), [])
    assert.equal(await page.evaluate(() => sessionStorage.length), 0)
    assert.deepEqual(await page.evaluate(() => caches.keys()), [])
    assert.equal(
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
      0,
    )
  }
  await page.goto(origin + '/?utm_source=sample#bills')
  await defaultBill()
  assert.equal(page.url(), origin + '/#bills')
  await checkStorage()
  await kWh.fill('7813')
  await gas.check()
  await page.locator('#gas-kwh').fill('24681')
  for (const field of await page.locator('.bill-controls input').all())
    assert.equal(await field.getAttribute('autocomplete'), 'off')
  await page.locator('.bill-row').filter({ hasText: 'London' }).click()
  await refresh()
  assert.equal(page.url(), origin + '/#bills')
  await page.locator('.bill-bottom button').click()
  await button('Enter my kWh for each period').click()
  const editor = page.locator('.bill-editor')
  assert.equal(await editor.getAttribute('method'), 'dialog')
  assert.equal(await editor.getAttribute('autocomplete'), 'off')
  for (const field of await editor.locator('input').all()) await field.fill('341')
  await button('Apply my usage').click()
  await page.keyboard.press('Escape')
  await gas.uncheck()
  await checkStorage()
  await reset.click()
  await defaultBill()
  await gas.check()
  assert.equal(await page.locator('#gas-kwh').inputValue(), String(typicalUsage.gas))
  await page.locator('.bill-bottom button').click()
  await button('Enter my kWh for each period').waitFor()
  await page.keyboard.press('Escape')
  await kWh.fill('7813')
  await page.goto(origin + '/about.html#privacy')
  assert.equal(await page.locator('a[href^="https:"]:not([rel~="noreferrer"])').count(), 0)
  await page.goBack()
  await defaultBill()
  // Exercise frozen-page restoration even if this engine disables its back/forward cache in tests.
  await kWh.fill('7813')
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    if (document.getElementById('kwh')) throw Error('A frozen bill was retained')
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await defaultBill()
  await button('Generation').click()
  const search = page.getByLabel('Search stations')
  assert.equal(await search.getAttribute('autocomplete'), 'off')
  assert.equal(await search.getAttribute('spellcheck'), 'false')
  await search.fill('synthetic-search')
  await refresh()
  assert.equal(page.url(), origin + '/#generation')
  await checkStorage()
  await page.reload()
  assert.equal(await search.inputValue(), '')
  await button('Map settings').click()
  const animation = page.getByLabel('Animation', { exact: true })
  assert.ok(await animation.isChecked())
  await animation.uncheck()
  await button('Close map settings').click()
  await button('Start auto tour').click()
  await button('Pause auto tour').click()
  await button('History').click()
  await page.locator('.history-plot').waitFor()
  await checkStorage()
  assert.deepEqual(
    calls,
    new Set(['/api/snapshot', '/data/stations.json', '/data/regions.json', '/data/history.json']),
  )
  await page.keyboard.press('Escape')
  // Only an explicit click may navigate to GitHub. Intercept the new tab
  // locally and check that it receives no referrer or access to the map.
  const repository = 'https://github.com/DataRelic/voltz'
  await context.route(
    repository,
    (route) => route.fulfill({ contentType: 'text/html', body: '<title>Repository</title>' }),
    { times: 1 },
  )
  const before = page.url()
  await page.getByRole('link', { name: 'GitHub', exact: true }).focus()
  const [github] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('Enter')])
  await github.waitForLoadState()
  assert.equal(github.url(), repository)
  assert.equal(await github.evaluate(() => document.referrer), '')
  assert.equal(await github.evaluate(() => window.opener), null)
  await github.close()
  assert.equal(page.url(), before)
  const blocked = await context.newPage()
  await blocked.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('Denied', 'SecurityError')
      },
    })
  })
  await blocked.goto(origin + '/#bills')
  await blocked.locator('#kwh').fill('3019')
  await blocked.getByRole('button', { name: 'Reset bill' }).click()
  assert.equal(await blocked.locator('#kwh').inputValue(), String(typicalUsage.electricity))
  assert.deepEqual(errors, [])
  console.log(
    engine +
      ' verified local-only entries, bill reset, history navigation, no saved settings, blocked storage and credential-free data requests.',
  )
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}
