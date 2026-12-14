import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { euroZones } from '../shared/context.ts'
import { exchange, findAt } from '../shared/power.ts'
import { HOUR } from '../shared/snapshot.ts'
import { latestPricedHour } from '../shared/evidence.ts'
import { describeHour } from '../src/share/hour.ts'
import type { Snapshot } from '../shared/snapshot.ts'

// Capture the interface against a single real snapshot. This keeps the grid
// and price readings consistent even if a feed refreshes during the run.
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/')
const directory = process.env.VOLTZ_SCREENSHOTS || 'docs/images'
const response = await fetch(new URL('/api/snapshot', base))
if (!response.ok) throw new Error('Cannot read the app snapshot. HTTP ' + response.status)
const snapshot: Snapshot = await response.json()
const { feeds } = snapshot
if (!feeds.grid?.data.length || !feeds.wind || !feeds.market?.data.price.length || !feeds.regions)
  throw new Error('Wait for grid, wind, price and regional data, then try again.')
if (euroZones.some((zone) => !feeds[zone]?.data.prices.length))
  throw new Error('Wait for the five European price feeds before capturing the Costs map.')
const screens = {
  generation: '.station-row',
  flows: '.country-label.no',
  wind: '.wind-label',
  demand: '.district-label',
  costs: '.market-row',
  bills: '.bill-row',
  history: '.history-plot',
}
const images = new Map<string, Buffer>()
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    locale: 'en-GB',
    timezoneId: 'Europe/London',
  })
  page.setDefaultTimeout(12000)
  await page.clock.setFixedTime(new Date())
  await page.route('**/api/snapshot', (route) => route.fulfill({ json: snapshot }))
  for (const [view, selector] of Object.entries(screens)) {
    await page.goto(new URL('#' + view, base).href)
    await page.locator(selector).first().waitFor()
    if (view === 'bills') await page.getByLabel('Include mains gas').check()
    await page.mouse.move(0, 0)
    await page.locator('.earth img').evaluate((img: HTMLImageElement) => img.decode())
    await page.evaluate(() => document.fonts.ready)
    // Let the map transitions finish and the wind trails fill the canvas.
    await page.waitForTimeout(view === 'wind' ? 2000 : 650)
    images.set(view, await page.screenshot({ type: 'png' }))
    console.info('Captured', view)
    if (view === 'flows') {
      const hour = latestPricedHour(feeds.grid.data, feeds.market.data.price)
      if (!hour) throw new Error('Wait for a complete priced hour before capturing the gallery.')
      await page.locator('footer .share-trigger').click()
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('.share-actions a[download]').click(),
      ])
      const png = await (await download.createReadStream()).toArray()
      images.set('hour', Buffer.concat(png))
      console.info('Shared hour', describeHour(hour).caption.split('\n').slice(0, 4))
      await page.keyboard.press('Escape')
      // The dialog returns keyboard focus to the footer across hash changes.
      // Keep that focus ring out of later screenshots.
      await page.locator('footer .share-trigger').blur()
    }
  }
} finally {
  await browser.close()
}
await mkdir(directory, { recursive: true })
for (const [view, buffer] of images) await writeFile(path.join(directory, view + '.png'), buffer)
const frame = feeds.grid.data.at(-1)!
console.info('Grid interval', frame.time, exchange(frame), '·', directory)
console.info('Wholesale reading', findAt(feeds.market.data.price, Date.parse(frame.time), 2 * HOUR))
