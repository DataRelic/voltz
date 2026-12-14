import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { chromium, firefox, webkit } from 'playwright-core'
import { handler, staticSite } from '../server/http.ts'
import { latestPricedHour } from '../shared/evidence.ts'
import { cables } from '../shared/power.ts'
import { CYCLE, HOUR, type Snapshot } from '../shared/snapshot.ts'
import { cardSize } from '../src/share/art.ts'
import { describeHour, hourSources } from '../src/share/hour.ts'

// The production bundle runs on a private loopback port with deterministic data.
// This exercises the real CSP, PNG encoder and file download without live requests.
const start = Date.parse('2026-10-24T23:00Z')
const stamp = (n: number) => new Date(start + n * CYCLE).toISOString()
const updated = stamp(24)
const grid = Array.from({ length: 24 }, (_, i) => ({
  time: stamp(i),
  fuels: { WIND: 12500, CCGT: 13200 },
  links: {
    ...Object.fromEntries(cables.map((c) => [c.id, 0])),
    INTIFA2: i < 18 ? 1200 : -600,
    INTNSL: -900,
  },
}))
const prices = [100, 120, 90, -10].map((value, i) => ({ time: stamp(i * 6), value }))
const snapshot: Snapshot = {
  feeds: {
    grid: { updated, data: grid },
    market: {
      updated,
      data: {
        price: prices,
        demand: [],
        frequency: [],
        windForecast: [],
        demandForecast: [],
        warnings: [],
      },
    },
  },
  failed: [],
}
let active = snapshot
const server = createServer(handler(() => active, await staticSite('dist', 'https://voltz.example')))
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
const engine = process.argv[2] ?? 'chromium'
if (engine !== 'chromium' && engine !== 'firefox' && engine !== 'webkit')
  throw new Error('Choose chromium, firefox or webkit.')
const browser = await { chromium, firefox, webkit }[engine].launch()
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
    timezoneId: 'America/New_York',
  })
  const errors: string[] = []
  page.setDefaultTimeout(6500)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (req) => {
    if (req.url().startsWith('blob:')) return
    const u = new URL(req.url())
    if (u.origin !== origin || u.search || req.method() !== 'GET' || req.postData())
      errors.push('Unexpected request ' + u.pathname)
  })
  await page.clock.setFixedTime(new Date(start + 2 * HOUR))
  // Keep the OS clipboard and native destinations completely out of this check.
  await page.addInitScript(() => {
    const capture = document.documentElement
    const expose = (name: string, value: string) =>
      (capture ?? document.documentElement).setAttribute('data-' + name, value)
    Object.defineProperties(navigator, {
      canShare: { value: (d: ShareData) => d.files?.length === 1 && d.files[0].type === 'image/png' },
      share: {
        value: async (d: ShareData) => {
          expose('shared', d.files![0].name)
          expose('caption', d.text!)
        },
      },
      clipboard: {
        configurable: true,
        value: {
          writeText: async (text: string) => expose('copied', text),
          write: async (items: ClipboardItem[]) =>
            expose('image', String((await items[0].getType('image/png')).size)),
        },
      },
    })
  })
  const share = page.locator('footer .share-trigger')
  const button = (name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true })
  const download = page.getByRole('link', { name: 'Download PNG' })
  const captured = (key: string) => page.locator('html').getAttribute('data-' + key)
  const close = () => page.keyboard.press('Escape')
  const hour = latestPricedHour(grid, prices)!
  const info = describeHour(hour)
  await page.goto(origin + '/#bills')
  assert.equal(
    await page.locator('meta[property="og:url"]').getAttribute('content'),
    'https://voltz.example/',
  )
  assert.equal(
    await page.locator('meta[property="og:image"]').getAttribute('content'),
    'https://voltz.example/voltz-preview.png',
  )
  await page.locator('#kwh').fill('7619')
  await page.getByLabel('Include mains gas').check()
  await page.locator('#gas-kwh').fill('26891')
  await share.click()
  await download.waitFor()
  assert.equal(await page.locator('.share-window span').innerText(), info.stamp)
  assert.equal(await captured('shared'), null)
  await page.getByText('Figures, prices and sources').click()
  for (const [label, href] of [
    ['Cable data for this hour (JSON)', hourSources(hour).flows],
    ['Matching GB prices (JSON)', hourSources(hour).prices],
  ]) {
    const link = page.getByRole('link', { name: label })
    assert.equal(await link.getAttribute('href'), href)
    assert.equal(await link.getAttribute('rel'), 'noreferrer')
  }
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
  assert.equal(file.suggestedFilename(), info.filename)
  const bytes = await (await file.createReadStream()).toArray()
  const png = Buffer.concat(bytes)
  assert.equal(png.subarray(1, 4).toString(), 'PNG')
  assert.equal(png.readUInt32BE(16), cardSize.width)
  assert.equal(png.readUInt32BE(20), cardSize.height)
  assert.ok(png.length > 80_000)
  await button('Copy image').click()
  await page.getByText('Image copied.', { exact: true }).waitFor()
  assert.equal(Number(await captured('image')), png.length)
  await button('Share image').click()
  assert.equal(await captured('shared'), info.filename)
  assert.equal(await captured('caption'), info.caption)
  assert.doesNotMatch(info.caption, /7619|26891|127\.0\.0\.1|voltz-dev|#bills/)
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('7619')), false)

  async function refresh(next: Snapshot) {
    active = next
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/snapshot')),
      page.evaluate(() => window.dispatchEvent(new Event('online'))),
    ])
  }
  const changed = structuredClone(snapshot)
  changed.feeds.market!.data.price[2].value = 320
  await refresh(changed)
  await page.waitForFunction(() =>
    document.querySelector('.import-badge b')?.textContent?.includes('192,000'),
  )
  await button('Copy text').click()
  assert.equal(await captured('copied'), info.caption, 'A data refresh changed the open card')
  await close()
  await page.getByRole('navigation').getByText('Flows', { exact: true }).click()
  await page.getByLabel('Previous five minutes').click()
  await share.click()
  await download.waitFor()
  assert.equal(await download.getAttribute('download'), 'voltz-gb-2026-10-25T0055Z.png')
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await button('Copy text').click()
  const field = page.getByRole('textbox', { name: 'Text to share' })
  assert.match(await field.inputValue(), /01:55 BST/)
  await close()
  await page.locator('.import-badge').click()
  await button('Share this hour').click()
  await download.waitFor()
  assert.ok(await button('Back to explanation').evaluate((el) => document.activeElement === el))
  assert.equal(await download.getAttribute('download'), info.filename)
  await close()
  await page.locator('.chapter').waitFor()
  assert.ok(await button('Share this hour').evaluate((el) => document.activeElement === el))
  await close()
  const missing = structuredClone(snapshot)
  missing.feeds.grid!.data = grid.slice(1)
  await refresh(missing)
  for (let n = 0; n < 12; n++) await page.getByLabel('Previous five minutes').click()
  await share.click()
  await page.getByText('This hour has gaps').waitFor()
  assert.equal(await download.count(), 0)
  await button('Use the latest complete hour').click()
  await download.waitFor()
  assert.equal(await download.getAttribute('download'), info.filename)
  await close()
  const none = structuredClone(snapshot)
  none.feeds.market!.data.price = []
  await refresh(none)
  await page.getByRole('navigation').getByText('Bills', { exact: true }).click()
  await share.click()
  await page.getByText('Waiting for a complete hour').waitFor()
  assert.equal(await download.count(), 0)
  await close()
  await page.getByRole('navigation').getByText('Wind', { exact: true }).click()
  const repo = page.locator('footer').getByRole('link', { name: 'GitHub', exact: true })
  assert.equal(await repo.getAttribute('target'), '_blank')
  for (const width of [320, 360, 375, 381, 390, 680, 760, 761, 768, 841, 961, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 })
    // The previous footer check scrolled to the bottom. Centre the credit so
    // the sticky tablet header cannot cover it as the viewport changes.
    await page.locator('.wind-credit').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    assert.ok(
      await page.locator('.wind-credit').evaluate((el) => {
        const r = el.getBoundingClientRect()
        return (
          document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('a') === el
        )
      }),
      'Credit obscured at ' + width,
    )
    assert.ok(await page.locator('footer').evaluate((f) => f.scrollWidth <= f.clientWidth + 1))
    await repo.click({ trial: true })
  }
  await page.locator('.history-trigger').click()
  await page.locator('.history-plot').waitFor()
  assert.equal(new URL(page.url()).hash, '#history')
  const metric = page.getByLabel('What to compare')
  const month = page.getByLabel('Selected month', { exact: true })
  const archive = (await (await page.request.get(origin + '/data/history.json')).json()) as {
    month: string
    thermal: number | null
  }[]
  await metric.selectOption('thermal')
  const gap = archive.find((m) => m.thermal === null)
  if (gap) {
    await month.selectOption(gap.month)
    assert.equal(await page.locator('.history-stats strong').innerText(), 'Incomplete')
    assert.match(await page.locator('.history .notice').innerText(), /days/)
  }
  await metric.selectOption('home')
  await month.selectOption('2026-11')
  assert.match(await page.locator('.history-stats strong').innerText(), /£858.13/)
  await page.locator('.history-plot input').press('ArrowLeft')
  assert.equal(await month.inputValue(), '2026-10')
  await metric.selectOption('imports')
  await page.getByRole('combobox', { name: 'Period', exact: true }).selectOption('24')
  assert.equal(await page.locator('.history-plot > div').count(), 24)
  await page.setViewportSize({ width: 320, height: 680 })
  assert.ok(await page.locator('dialog').evaluate((el) => el.clientWidth >= el.scrollWidth - 1))
  await close()
  await page.waitForURL('**/#wind')
  assert.deepEqual(errors, [])
  console.log(
    engine +
      ' verified PNG, local copy and native share payloads, privacy, replay, incomplete hours, wind credit and History.',
  )
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}
