import { strict as assert } from 'node:assert'
import { chromium, type Page, type Locator } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import type { Snapshot } from '../shared/snapshot.ts'
import { annualBill, billYear, pastBill, quarters } from '../shared/bills.ts'
import { latestPricedHour, latestWindHour } from '../shared/evidence.ts'
import { compareReductions } from '../shared/reductions.ts'
import { money, atTime, flowMw, netWindPayment, unitPence } from '../src/format.ts'
import { exchange, netFor, neighbours } from '../shared/power.ts'

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/')
const capture = process.env.VOLTZ_SCREENSHOTS
if (capture) await mkdir(capture, { recursive: true })
const browser = await chromium.launch()
const errors: string[] = []
function guard(p: Page) {
  p.setDefaultTimeout(7500)
  p.on('pageerror', (err) => errors.push(err.stack ?? err.message))
  p.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning')
      errors.push(message.text().slice(0, 320))
  })
}
async function shot(p: Page, label: string) {
  if (!capture) return
  await p.waitForTimeout(540)
  await p.screenshot({ path: capture + '/' + label + '.png', fullPage: true })
}
async function layout(p: Page) {
  assert.ok(await p.locator('.import-badge').isVisible(), 'Expected the import estimate on every view')
  const issues = await p.evaluate(() => {
    const problems: string[] = []
    const root = document.documentElement
    if (root.scrollWidth > window.innerWidth) problems.push('Horizontal document overflow')
    const desktop = window.innerWidth > 960 && window.innerHeight >= 700
    if (desktop && root.scrollHeight > window.innerHeight) problems.push('Vertical document overflow')
    for (const node of document.querySelectorAll<HTMLElement>(
      '.top,.side,.timeline,.monitor,footer,.footer-actions',
    )) {
      if (node.scrollWidth > node.clientWidth + 1) problems.push(node.className + ' width')
      if (desktop && node.scrollHeight > node.clientHeight + 1)
        problems.push(node.className + ' height ' + (node.scrollHeight - node.clientHeight))
    }
    const items = [
      ...document.querySelectorAll<HTMLElement>(
        '.mast,nav,.tools,.map-tools,.chart-label,.time-actions,.time-lead,.footer-actions > *',
      ),
    ]
    for (let i = 0; i < items.length; i++) {
      const rect = items[i].getBoundingClientRect()
      if (rect.left < -2 || rect.right > innerWidth + 2)
        problems.push(items[i].className + ' outside viewport')
      for (const other of items.slice(i + 1)) {
        const b = other.getBoundingClientRect()
        if (
          Math.min(b.right, rect.right) - Math.max(b.left, rect.left) > 5 &&
          Math.min(b.bottom, rect.bottom) - Math.max(b.top, rect.top) > 5
        )
          problems.push(items[i].className + ' overlaps ' + other.className)
      }
    }
    if (/NaN|undefined|Infinity/.test(document.body.innerText))
      problems.push('Non-finite or missing data rendered')
    return problems
  })
  assert.deepEqual(
    issues,
    [],
    p.url() + ' ' + JSON.stringify(p.viewportSize()) + ' ' + issues.join(', '),
  )
}

const button = (p: Page | Locator, name: string) => p.getByRole('button', { name, exact: true })
async function scene(p: Page, name: string) {
  await button(p.locator('nav'), name).click()
  await p.locator('.scene-' + name).waitFor()
  await p.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
}
async function close(p: Page) {
  await p.keyboard.press('Escape')
  await p.locator('dialog').waitFor({ state: 'detached' })
}
async function main() {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    timezoneId: 'America/New_York',
    locale: 'en-GB',
  })
  guard(p)
  const response = await p.request.get(new URL('/api/snapshot', base).href)
  assert.ok(response.ok(), 'Snapshot unavailable')
  const snapshot: Snapshot = await response.json()
  const grid = snapshot.feeds.grid?.data
  assert.ok(grid && grid.length > 1, 'Expected a grid history')
  await p.goto(new URL('#flows', base).href)
  await p.locator('.country-label.no').waitFor()
  await p.evaluate(() => document.fonts.ready)
  await p.locator('.earth img').evaluate((el: HTMLImageElement) => el.decode())
  const imageWidth = await p.locator('.earth img').evaluate((el: HTMLImageElement) => el.naturalWidth)
  assert.ok(imageWidth >= 3000, 'Atlas did not load')
  assert.equal(await p.locator('.cable').count(), 10)
  assert.equal(await p.locator('.country-label').count(), 7)
  assert.equal(await p.locator('.flow-direction').count(), 7)
  for (const label of await p.locator('.country-label').all()) {
    const text = await label.textContent()
    assert.match(text ?? '', /Into GB|Out of GB|No net flow/)
  }
  assert.ok(await p.locator('.ring').isVisible())
  assert.match(await p.locator('.clock').innerText(), /GMT|BST/)
  await layout(p)
  await shot(p, 'flows')
  await button(p, 'See all 10 power cables').click()
  assert.equal(await p.locator('dialog button.cable-row').count(), 10)
  await p.locator('dialog button.cable-row').filter({ hasText: 'ElecLink' }).click()
  assert.equal(await p.locator('.connection').count(), 3)
  await shot(p, 'french-links')
  await button(p, 'Close detail').click()
  await p.locator('.country-label.no').click()
  assert.match(await p.locator('.right-side').innerText(), /North Sea Link/)
  await p.keyboard.press('Escape')
  assert.equal(await p.locator('.connection').count(), 0)
  await button(p, 'Map settings').click()
  await p.getByLabel('Cables', { exact: true }).uncheck()
  assert.equal(await p.locator('.cable').count(), 0)
  await p.getByLabel('Cables', { exact: true }).check()
  await p.getByLabel('Animation', { exact: true }).uncheck()
  assert.equal(await p.locator('.current').count(), 0)
  assert.equal(await p.locator('animateMotion').count(), 0)
  assert.equal(await p.locator('.flow-direction').count(), 7)
  await p.getByLabel('Animation', { exact: true }).check()
  await button(p, 'Close map settings').click()
  const earth = p.locator('.earth')
  const width = (await earth.boundingBox())!.width
  await button(p, 'Zoom in').click()
  assert.ok((await earth.boundingBox())!.width > width)
  await button(p, 'Reset map').click()
  assert.equal((await earth.boundingBox())!.width, width)
  await button(p, 'Expand map').click()
  assert.equal(await p.locator('.side').count(), 0)
  await button(p, 'Restore panels').click()
  assert.equal(await p.locator('.side').count(), 2)
  await button(p, 'Previous five minutes').click()
  assert.ok(await p.locator('.health.replay').isVisible())
  const selected = await p.locator('.selected-time').innerText()
  await scene(p, 'Generation')
  assert.equal(await p.locator('.selected-time').innerText(), selected)
  await button(p, 'Go live').click()
  await scene(p, 'Flows')
  await button(p, 'Play last 24 hours').click()
  const scrubber = p.getByRole('slider')
  const start = await scrubber.inputValue()
  await p.waitForFunction(
    (t) => Number(document.querySelector<HTMLInputElement>('.chart-track input')?.value) > Number(t),
    start,
  )
  await button(p, 'Pause playback').click()
  await scrubber.press('Home')
  assert.equal(await scrubber.inputValue(), '0')
  await scrubber.press('End')
  assert.ok(await p.locator('.health.live,.health.delayed').isVisible())
  await p.locator('.reading').filter({ hasText: 'GB demand' }).click()
  await p.locator('.demand-mix').waitFor()
  await button(p, 'Compare the three nations').click()
  await p.locator('dialog').waitFor()
  assert.equal(await p.locator('.nation-grid h4').count(), 3)
  await shot(p, 'nations')
  await close(p)
  await p.getByLabel('Electricity consumption area').selectOption('_P')
  await button(p, 'See household rates here').click()
  assert.equal(await p.locator('.hero h1').innerText(), 'Home electricity bill')
  assert.equal(await p.locator('.main-stat .kicker').textContent(), 'Northern Scotland rates')
  await button(p, 'Jan – Mar 2027').click()
  await p.locator('#kwh').fill('3200')
  await p.locator('#kwh').press('Enter')
  assert.equal(
    await p.locator('.bill-projection strong').innerText(),
    money(annualBill('_P', 3200, 1).total),
  )
  await p.locator('.bill-row').filter({ hasText: 'London' }).click()
  assert.equal(await p.locator('.main-stat .kicker').textContent(), 'London rates')
  await p.locator('.bill-bottom button').click()
  assert.match(await p.locator('dialog').innerText(), /3,200 kWh/i)
  assert.match(await p.locator('dialog').innerText(), /Why do prices vary by area/)
  await close(p)
  await scene(p, 'Generation')
  const search = p.getByRole('searchbox')
  await search.fill('gwynt y mor')
  assert.equal(await p.locator('.station-row').count(), 1)
  await p.locator('.station-row').first().click()
  assert.match(await p.locator('.profile-name').innerText(), /Gwynt y Môr/)
  await shot(p, 'station')
  await button(p, 'Back to station list').click()
  await button(p, 'Reset').click()
  await p.getByLabel('Country', { exact: true }).selectOption('Scotland')
  await p.getByLabel('Fuel type', { exact: true }).selectOption('nuclear')
  await p.locator('.station-row').filter({ hasText: 'Torness' }).click()
  assert.match(await p.locator('.site-detail').innerText(), /1,200/)
  if (snapshot.feeds.plans)
    assert.match(await p.locator('.site-detail').innerText(), /Planned output|No plan/)
  await scene(p, 'Wind')
  assert.equal(await p.locator('.wind-marker').count(), 7)
  await p.locator('.wind-row').filter({ hasText: 'Moray East' }).click()
  if (snapshot.feeds.market?.data.windForecast.length) {
    await button(p, 'See peak on map').click()
    assert.ok(await p.locator('.health.forecast').isVisible())
    await button(p, 'Go live').click()
  }
  const feeds = snapshot.feeds
  const cuts = compareReductions(
    feeds.curtailment?.data ?? [],
    feeds.transfers?.data ?? [],
    feeds.windBids?.data,
    grid,
  ).events
  if (cuts.length) {
    await button(p, 'Which farms were affected?').click()
    await p.locator('.reductions .cut-row').first().waitFor()
    assert.equal(new URL(p.url()).hash, '#reductions')
    const last = cuts.at(-1)!
    assert.ok(
      (await p.locator('.cut-timeline input').getAttribute('aria-valuetext'))?.startsWith(
        atTime(last.time),
      ),
    )
    if (last.bid) {
      assert.equal((await p.locator('.cut-payment b').innerText()).trim(), netWindPayment(last.bid))
      await button(p, 'Show net payments in pounds').click()
      assert.equal(await p.locator('.cut-row b.receipt,.cut-row b.refund').count(), last.sites.length)
      const top = last.bid.sites.find((s) => s.code === last.sites[0].code)!
      const net = top.received - top.returned
      assert.equal(
        await p.locator('.cut-row b').first().innerText(),
        money(net, Math.abs(net) < 1 ? 2 : 0),
      )
      await shot(p, 'wind-payments')
      await button(p, 'Show reductions in MW').click()
      await p.locator('.cut-payment').click()
      assert.deepEqual(await p.locator('dialog .bid-amounts strong').allTextContents(), [
        money(last.bid.received, 0),
        money(last.bid.returned, 0),
      ])
      await p.locator('dialog summary').click()
      assert.equal(await p.locator('dialog tbody tr').count(), last.bid.sites.length)
      await close(p)
    }
    if (last.links) {
      for (const n of neighbours) {
        const net = netFor({ links: last.links }, n)
        const label = p.locator('.country-label.' + n.slug)
        assert.equal(
          await label.locator('.flow-direction').innerText(),
          net > 0 ? 'Into GB' : net < 0 ? 'Out of GB' : 'No net flow',
        )
        assert.equal(
          (await label.locator('.map-flow').innerText()).replace(/\s/g, ''),
          flowMw(net) + 'MW',
        )
      }
      await p.locator('.country-label.fr').click()
      assert.equal(await p.locator('dialog .cable-value').count(), 10)
      assert.equal(await p.locator('dialog .cable-row.marked').count(), 3)
      assert.match(
        await p.locator('dialog').innerText(),
        last.transfer?.links ? /NESO half-hour averages/ : /Elexon half-hour averages/,
      )
      await close(p)
    }
    if (cuts.length > 1) {
      const stamp = await p.locator('.stamp').innerText()
      await button(p, 'Previous wind reduction').click()
      assert.notEqual(await p.locator('.stamp').innerText(), stamp)
      await p.locator('.cut-timeline input').press('ArrowRight')
      assert.equal(await p.locator('.stamp').innerText(), stamp)
      await p.locator('.cut-timeline input').press('Home')
      await button(p, 'Latest').click()
    }
    await button(p, 'How to read these figures').click()
    await p
      .locator('dialog')
      .getByText(/MW turned down/)
      .waitFor()
    await close(p)
  }
  await scene(p, 'Costs')
  await button(p, 'How this is calculated').click()
  await p
    .locator('dialog')
    .getByText(/index for the matching half hour/)
    .waitFor()
  await close(p)
  await button(p, 'Balancing').click()
  await p.locator('.month').first().click()
  assert.match(await p.locator('.main-stat').innerText(), /APRIL|April/)
  await button(p, 'Network').click()
  await p.locator('.boundary-label').filter({ hasText: 'Scotland to England' }).click()
  assert.equal(await p.locator('.boundary-detail h2').innerText(), 'Scotland to England')
  const high = button(p, 'Go to highest day')
  if (await high.isVisible()) await high.click()
  await button(p, 'All six areas').click()
  await button(p, 'Data sources').click()
  assert.equal(await p.locator('.source-row').count(), 17)
  await shot(p, 'sources')
  await close(p)
  console.info('Interactive checks passed')
  for (const [w, h] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [320, 675],
  ]) {
    await p.setViewportSize({ width: w, height: h })
    for (const name of [
      'Flows',
      'Generation',
      'Demand',
      'Wind',
      'Reductions',
      'Costs',
      'Balancing',
      'Network',
      'Bills',
    ]) {
      if (['Reductions', 'Balancing', 'Network'].includes(name)) await button(p, name).click()
      else await scene(p, name)
      await p.waitForTimeout(90)
      await layout(p)
      if (w === 1440 || w === 390) await shot(p, w + '-' + name.toLowerCase())
    }
    console.info('Layouts passed at ' + w + ' × ' + h)
  }
  await p.close()
}
async function explainer() {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    timezoneId: 'America/New_York',
  })
  guard(p)
  // Keep the displayed frame stable even if a new publication arrives mid-test.
  const snapshot = (await (await p.request.get(new URL('/api/snapshot', base).href)).json()) as Snapshot
  await p.route('**/api/snapshot', (route) => route.fulfill({ json: snapshot }))
  const feeds = snapshot.feeds
  const hour = latestPricedHour(feeds.grid!.data, feeds.market?.data.price ?? [])
  const badge = p.locator('.import-badge')
  const dialog = p.locator('dialog.explainer')
  await p.goto(new URL('#generation', base).href)
  await badge.waitFor()
  await p.evaluate(() => document.fonts.ready)
  const value = await badge.locator('b').textContent()
  if (hour)
    assert.ok(
      value?.includes(
        Math.abs(hour.imports) >= 1e6 ? money(hour.imports / 1e6, 2) + 'm' : money(hour.imports, 0),
      ),
    )
  else assert.equal(value, '—')
  await button(p, 'Previous five minutes').click()
  assert.equal(await badge.locator('b').textContent(), value)
  await badge.click()
  await dialog.waitFor()
  assert.equal(new URL(p.url()).hash, '#why')
  if (hour) {
    assert.deepEqual(await dialog.locator('.trade-meter strong').allTextContents(), [
      money(hour.imports, 0),
      money(hour.exports, 0),
    ])
    await dialog.locator('summary').click()
    assert.equal(await dialog.locator('tbody tr').count(), hour.links.length)
  }
  await button(dialog, 'What did we pay to turn wind down?').click()
  const bids = latestWindHour(
    feeds.windBids?.data ?? [],
    feeds.grid!.data,
    feeds.market?.data.price ?? [],
  )
  if (bids) {
    assert.deepEqual(await dialog.locator('.bid-amounts strong').allTextContents(), [
      money(bids.received, 0),
      money(bids.returned, 0),
    ])
    if (bids.trade)
      assert.ok(
        (await dialog.locator('.wind-evidence p').innerText()).includes(money(bids.trade.imports, 0)),
      )
  }
  const date = dialog.getByLabel('Constraint cost date')
  const days = feeds.network?.data ?? []
  if (days.length > 1) {
    await date.selectOption({ index: 1 })
    assert.equal(await date.inputValue(), days.at(-2)!.date)
    assert.ok(
      (await dialog.locator('.thermal-evidence p').innerText()).includes(
        money(days.at(-2)!.thermal, 0),
      ),
    )
  }
  const { events } = compareReductions(
    feeds.curtailment?.data ?? [],
    feeds.transfers?.data ?? [],
    feeds.windBids?.data,
    feeds.grid!.data,
  )
  if (bids?.lastCut && events.some((e) => e.time === bids.lastCut && e.bid)) {
    await button(dialog, 'See the last cut and payments by farm').click()
    await p.locator('.cut-timeline input').waitFor()
    assert.equal(await button(p, 'Show net payments in pounds').getAttribute('aria-pressed'), 'true')
    assert.ok(
      (await p.locator('.cut-timeline input').getAttribute('aria-valuetext'))?.startsWith(
        atTime(bids.lastCut),
      ),
    )
    if (await p.locator('.prior-transfer').count()) {
      await p.locator('.prior-transfer').click()
      assert.match(await p.locator('.cut-transfer').innerText(), /Scottish border/)
    }
    await badge.click()
    await button(dialog, 'Grid limits').click()
  }
  const overlap = events.findLast((e) => e.trade && e.trade.net > 0) ?? events.findLast((e) => e.trade)
  if (overlap) {
    await dialog.locator('.paired-event').click()
    await p.locator('.cut-timeline input').waitFor()
    assert.equal(new URL(p.url()).hash, '#reductions')
    assert.ok(
      (await p.locator('.cut-timeline input').getAttribute('aria-valuetext'))?.startsWith(
        atTime(overlap.time),
      ),
    )
    await badge.click()
  }
  await button(dialog, 'Your bill').click()
  const area = dialog.getByLabel('Bill breakdown area')
  assert.equal(await area.locator('option').count(), 15)
  await area.selectOption('_P')
  assert.deepEqual(await dialog.locator('.bill-stacks strong').allTextContents(), ['£860', '£1,011'])
  await button(dialog, 'Compare regions at your own usage').click()
  assert.equal(await p.locator('.main-stat .kicker').textContent(), 'Northern Scotland rates')
  await badge.click()
  await button(dialog, 'Decisions').click()
  assert.equal(new URL(p.url()).hash, '#why-policy')
  await close(p)
  await p.waitForURL('**/#bills')
  await p.goto(new URL('#why-policy', base).href)
  await p.reload()
  await dialog.locator('.audit').waitFor()
  await p.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [1440, 900],
    [961, 720],
    [681, 845],
    [390, 844],
    [320, 675],
  ]) {
    await p.setViewportSize({ width, height })
    for (const [tab, hash] of [
      ['Imports', 'why'],
      ['Grid limits', 'why-grid'],
      ['Your bill', 'why-bills'],
      ['Decisions', 'why-policy'],
    ]) {
      await button(dialog, tab).click()
      await p.waitForURL('**/#' + hash)
      if (width === 1440 || width === 390) await shot(p, width + '-' + hash)
      if (tab === 'Imports' && hour) await dialog.locator('summary').click()
      const overflow = await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)
      assert.ok(overflow <= 1, tab + ' overflows by ' + overflow + 'px at ' + width)
      const wrapped = await dialog.locator('.money-table td').evaluateAll((cells) =>
        cells.some((cell) => {
          const range = document.createRange()
          range.selectNodeContents(cell)
          return new Set([...range.getClientRects()].map((rect) => rect.top)).size > 1
        }),
      )
      assert.equal(wrapped, false, tab + ' splits monetary amounts at ' + width)
    }
  }
  await p.close()
  console.info('Import badge, evidence, linked half hours, household costs and share links passed')
}
async function historicalBills() {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    timezoneId: 'America/New_York',
  })
  guard(p)
  await p.clock.setFixedTime(new Date('2026-12-14T00:01Z'))
  await p.goto(new URL('#bills', base).href)
  const past = p.locator('.bill-past')
  const annual = p.locator('.bill-projection')
  await past.waitFor()
  await p.evaluate(() => document.fonts.ready)
  assert.equal(await past.getAttribute('aria-pressed'), 'true')
  assert.match(await past.innerText(), /Last 12 months[\s\S]*14 Dec 25 – 13 Dec 26[\s\S]*£863.21/)
  assert.match(await annual.innerText(), /At today’s prices[\s\S]*£858.13/)
  assert.match(await p.locator('.bill-delta').innerText(), /£5.08 less/)
  assert.match(await p.locator('.bill-detail').innerText(), /£659.02[\s\S]*£204.19/)
  assert.match(await past.innerText(), /£71.93\/month/)
  const north = p.locator('.bill-row').filter({ hasText: 'Northern Scotland' })
  const pin = p.locator('.region-label').filter({ hasText: 'N Scotland' })
  assert.match(await north.innerText(), /£881/)
  assert.match(await pin.innerText(), /£881/)
  await layout(p)
  await annual.click()
  assert.equal(await annual.getAttribute('aria-pressed'), 'true')
  assert.match(await north.innerText(), /£860/)
  assert.match(await pin.innerText(), /£860/)
  await pin.click()
  assert.equal(await past.locator('strong').innerText(), '£881.50')
  assert.equal(await annual.locator('strong').innerText(), '£859.91')
  await button(p, quarters[1].label).click()
  assert.equal(await past.locator('strong').innerText(), '£881.50')
  assert.equal(await annual.locator('strong').innerText(), '£1,010.96')
  assert.doesNotMatch(await annual.innerText(), /today/)
  await past.click()
  assert.equal(await past.getAttribute('aria-pressed'), 'true')
  assert.match(await north.innerText(), /£881/)
  await layout(p)
  await button(p, 'GB average rates').click()
  await button(p, quarters[0].label).click()
  for (const [width, height] of [
    [768, 1024],
    [390, 844],
    [320, 675],
  ]) {
    await p.setViewportSize({ width, height })
    // Wait until the map’s ResizeObserver has replaced the desktop labels.
    await p.waitForFunction(() => {
      const atlas = document.querySelector('.atlas')
      const map = document.querySelector('.regions-svg')
      return atlas && map && Math.abs(Number(map.getAttribute('width')) - atlas.clientWidth) <= 1
    })
    const order = await p.evaluate(() => {
      const area = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const past = area('.bill-past'),
        projection = area('.bill-projection')
      return (
        past.top >= area('.top').bottom &&
        projection.bottom <= Math.min(innerHeight, area('.atlas').top)
      )
    })
    assert.ok(order, 'Both bill totals should be visible before the map at ' + width)
    await layout(p)
  }
  await p.locator('.bill-bottom button').click()
  const guide = p.locator('dialog')
  assert.equal(await guide.locator('.bill-history .line-item').count(), 6)
  assert.match(await guide.innerText(), /146.74 kWh × 26.35p[\s\S]*18 days × 53.68p/)
  await button(guide, 'Enter my kWh for each period').click()
  const inputs = guide.locator('.bill-editor input')
  const apply = button(guide, 'Apply my usage')
  assert.equal(await inputs.count(), 5)
  assert.ok(await inputs.first().evaluate((el) => document.activeElement === el))
  assert.ok(await apply.isDisabled())
  const figures = [280, 821, 740, 490, 569]
  for (const [i, n] of figures.entries()) await inputs.nth(i).fill(String(n))
  assert.ok(await apply.isEnabled())
  for (const n of ['-1', '1.5', '14000']) {
    await inputs.first().fill(n)
    assert.ok(await apply.isDisabled())
  }
  await inputs.first().fill('280')
  assert.ok(await guide.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await apply.click()
  const year = billYear('2026-12-14')!
  const custom = pastBill('GB', 2900, year, figures)
  assert.match(await guide.innerText(), /280 kWh × 26.35p/)
  assert.ok((await guide.innerText()).includes(money(custom.total)))
  await close(p)
  assert.equal(await p.locator('#kwh').inputValue(), '2900')
  assert.equal(await past.locator('strong').innerText(), money(custom.total))
  assert.equal(await annual.locator('strong').innerText(), money(annualBill('GB', 2900, 0).total))
  assert.equal(await past.getAttribute('aria-pressed'), 'true')
  await north.click()
  assert.equal(
    await past.locator('strong').innerText(),
    money(pastBill('_P', 2900, year, figures).total),
  )
  await p.locator('.figure-help').click()
  await button(guide, 'Rates & usage').click()
  await button(guide, 'Edit my kWh').click()
  assert.equal(await inputs.first().inputValue(), '280')
  await inputs.nth(1).fill('900')
  await button(guide, 'Cancel').click()
  assert.match(await guide.innerText(), /821 kWh/)
  await button(guide, 'Use seasonal estimate').click()
  await close(p)
  assert.equal(await past.locator('strong').innerText(), money(pastBill('_P', 2900, year).total))
  // A page left open rolls forward at the next snapshot, even outside the UK.
  await p.clock.setFixedTime(new Date('2026-12-15T00:01Z'))
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await past.getByText('15 Dec 25 – 14 Dec 26').waitFor()
  assert.equal(
    await past.locator('strong').innerText(),
    money(pastBill('_P', 2900, billYear('2026-12-15')!).total),
  )
  await p.locator('#kwh').fill('0')
  assert.equal(
    await past.locator('strong').innerText(),
    money(pastBill('_P', 0, billYear('2026-12-15')!).total),
  )
  await layout(p)
  await p.clock.setFixedTime(new Date('2027-01-01T00:01Z'))
  await p.reload()
  await past.waitFor()
  assert.match(await annual.innerText(), /At today’s prices[\s\S]*£1,017.16/)
  assert.match(await past.innerText(), /1 Jan 26 – 31 Dec 26/)
  await p.clock.setFixedTime(new Date('2027-04-02T00:01Z'))
  await p.reload()
  await annual.waitFor()
  assert.equal(await past.count(), 0)
  assert.doesNotMatch(await annual.innerText(), /today/)
  assert.match(await p.locator('.main-stat').innerText(), /Last 12 months unavailable/)
  await layout(p)
  await p.close()
  console.info('Past rates, regional map, custom kWh and price changes passed')
}

async function householdBills() {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  guard(p)
  await p.clock.setFixedTime(new Date('2026-12-14T10:00Z'))
  await p.goto(new URL('#bills', base).href)
  const guide = p.locator('dialog')
  const past = p.locator('.bill-past')
  const projection = p.locator('.bill-projection')
  const gas = p.getByRole('checkbox', { name: 'Include mains gas' })
  const spending = p.locator('.survey-link')
  await past.waitFor()
  await p.evaluate(() => document.fonts.ready)
  assert.ok(!(await gas.isChecked()))
  assert.match(await spending.innerText(), /£86.67/)
  await spending.click()
  assert.match(await guide.innerText(), /£20.00 a week[\s\S]*£86.67 a month[\s\S]*£1,040 a year/)
  assert.match(await guide.innerText(), /£147.77[\s\S]*£61.10[\s\S]*£166.83[\s\S]*£93.17/)
  assert.match(await guide.innerText(), /Northern Ireland[\s\S]*no mains gas/)
  assert.ok(await guide.locator('a[href*="ons.gov.uk"]').count())
  await button(guide, 'Your estimate').click()
  assert.match(await guide.innerText(), /£846.95[\s\S]*£863.21[\s\S]*£858.13[\s\S]*£16.26 more/)
  assert.match(await guide.innerText(), /standing charge[\s\S]*VAT[\s\S]*gas power station/i)
  await close(p)
  await gas.check()
  const gasUse = p.locator('#gas-kwh')
  assert.equal(await gasUse.inputValue(), '9500')
  assert.match(await spending.innerText(), /£147.77/)
  assert.match(await past.innerText(), /£1,597.88[\s\S]*£133.16\/month/)
  assert.match(await projection.innerText(), /£1,723.61[\s\S]*£143.63\/month/)
  assert.match(
    await p.locator('.bill-detail').innerText(),
    /Electricity[\s\S]*£863.21[\s\S]*Mains gas[\s\S]*£734.67/,
  )
  await layout(p)
  await p.locator('.bill-bottom button').click()
  await button(guide, 'Mains gas').click()
  assert.match(await guide.innerText(), /7.97p\/kWh \+ 29.68p\/day/)
  await button(guide, 'Enter my kWh for each period').click()
  assert.match(await guide.innerText(), /cubic metres/)
  const entries = guide.locator('.bill-editor input')
  const quantities = [600, 3400, 2100, 1400, 3000]
  for (const [i, n] of quantities.entries()) await entries.nth(i).fill(String(n))
  await button(guide, 'Apply my usage').click()
  await close(p)
  assert.equal(await gasUse.inputValue(), '10500')
  const year = billYear('2026-12-14')!
  assert.equal(
    await past.locator('strong').innerText(),
    money(pastBill('GB', 2500, year).total + pastBill('GB', 10500, year, quantities, 'gas').total),
  )
  await gas.uncheck()
  assert.equal(await past.locator('strong').innerText(), '£863.21')
  await gas.check()
  assert.equal(await gasUse.inputValue(), '10500')
  await gasUse.fill('0')
  assert.match(await p.locator('.bill-bottom').innerText(), /daily charge/)
  assert.equal(
    await projection.locator('strong').innerText(),
    money(annualBill('GB', 2500, 0).total + annualBill('GB', 0, 0, 'gas').total),
  )
  await gasUse.fill('60000')
  await p.locator('#kwh').fill('15000')
  await button(p, quarters[1].label).click()
  await p.locator('.bill-row').filter({ hasText: 'N Wales & Merseyside' }).click()
  for (const [width, height] of [
    [961, 700],
    [681, 880],
    [320, 675],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    )
    await layout(p)
  }
  await spending.click()
  for (const name of ['UK spending', 'Your estimate', 'Rates & usage', 'Mains gas']) {
    await button(guide, name).click()
    assert.ok(await guide.evaluate((el) => el.scrollWidth <= el.clientWidth), name + ' guide width')
  }
  await close(p)
  await scene(p, 'Costs')
  const link = p.locator('.household-rate')
  const home = annualBill('_D', 15000, 0)
  assert.ok((await link.innerText()).includes(money(home.total / 12)))
  assert.ok((await link.innerText()).includes(home.unit.toFixed(2) + 'p/kWh'))
  await link.click()
  assert.ok(!(await gas.isChecked()))
  assert.equal(await projection.locator('strong').innerText(), money(home.total))
  assert.equal(await projection.getAttribute('aria-pressed'), 'true')
  await p.clock.setFixedTime(new Date('2027-04-02T00:01Z'))
  await p.reload()
  await scene(p, 'Costs')
  assert.equal(await link.count(), 0, 'Expired prices must not be presented as current')
  await p.close()
  console.info(
    'UK spending, yearly comparisons, domestic gas and wholesale to home tariff links passed',
  )
}

async function readings() {
  const p = await browser.newPage({ viewport: { width: 961, height: 700 }, reducedMotion: 'reduce' })
  guard(p)
  const snapshot = (await (await p.request.get(new URL('/api/snapshot', base).href)).json()) as Snapshot
  const frame = snapshot.feeds.grid!.data.at(-1)!
  const market = snapshot.feeds.market!.data
  const start = Math.floor(Date.parse(frame.time) / 1800000) * 1800000
  // Cover a late price publication without extending its price into the unpriced period.
  const previous = new Date(start - 1800000).toISOString()
  market.price = [{ time: previous, value: 150.93 }]
  await p.route('**/api/snapshot', (route) => route.fulfill({ json: snapshot }))
  await p.goto(new URL('#bills', base).href)
  await p.locator('.scene-Bills').waitFor()
  await p.evaluate(() => document.fonts.ready)
  await button(p, quarters[0].label).click()
  const headline = p.locator('.main-stat')
  const guide = button(p, 'What does this figure mean?')
  assert.match(await headline.innerText(), /GB AVERAGE RATES/)
  assert.match(await headline.innerText(), /Home electricity bill/)
  assert.match(await headline.innerText(), /£858/)
  assert.match(await headline.innerText(), /one household/)
  assert.match(await headline.innerText(), /2,500 kWh/)
  assert.match(await p.locator('.bill-detail').innerText(), /£658.00[\s\S]*£200.13/)
  assert.match(await p.locator('.bill-projection').innerText(), /£71.51\/month/)
  assert.match(await p.locator('.stamp').innerText(), /Oct.*Dec 2026/)
  await layout(p)
  await guide.click()
  assert.match(await p.locator('dialog').innerText(), /£858.13/)
  await close(p)
  await p.locator('#kwh').fill('0')
  assert.match(await headline.innerText(), /£200/)
  assert.match(await p.locator('.bill-bottom').innerText(), /daily charge/)
  await p.locator('#kwh').fill('15000')
  await p.locator('#kwh').press('Enter')
  await p.locator('.bill-row').filter({ hasText: 'N Wales & Merseyside' }).click()
  await button(p, quarters[1].label).click()
  assert.match(await headline.innerText(), /15,000 kWh/)
  assert.match(await p.locator('.stamp').innerText(), /Jan.*Mar 2027/)
  assert.ok((await headline.innerText()).includes(money(annualBill('_D', 15000, 1).total)))
  await layout(p)
  await p.setViewportSize({ width: 320, height: 675 })
  await layout(p)
  await p.locator('.bill-row').filter({ hasText: 'London' }).click()
  assert.equal(await p.evaluate(() => window.scrollY), 0)
  assert.equal(await p.locator('.main-stat .kicker').textContent(), 'London rates')
  assert.ok((await headline.innerText()).includes(money(annualBill('_C', 15000, 1).total)))
  await guide.click()
  assert.match(await p.locator('dialog').innerText(), /15,000 kWh/i)
  await button(p, 'Where does the money go?').click()
  assert.match(await p.locator('dialog').innerText(), /2,500 kWh[\s\S]*15,000 kWh/)
  await close(p)
  await p.setViewportSize({ width: 1280, height: 720 })
  for (const name of ['Generation', 'Flows', 'Demand', 'Wind']) {
    await scene(p, name)
    if (name === 'Flows') {
      const { net } = exchange(frame)
      assert.equal(
        await headline.locator('h1').innerText(),
        net > 0 ? 'Britain imported' : net < 0 ? 'Britain exported' : 'Equal in and out',
      )
      if (net)
        assert.equal(
          await headline.locator('.flow-comparison').innerText(),
          net > 0 ? 'more than it exported' : 'more than it imported',
        )
    }
    if (name === 'Demand') assert.match(await p.locator('.carbon-scale').innerText(), /CO₂ per unit/)
    await guide.click()
    assert.match(await p.locator('dialog').innerText(), /1,000 megawatts/)
    assert.match(await p.locator('dialog').innerText(), /kilowatt-hour/)
    await close(p)
  }
  await scene(p, 'Costs')
  assert.ok((await headline.innerText()).includes(unitPence(150.93)))
  assert.match(await headline.innerText(), /Last published price/)
  assert.ok((await p.locator('.stamp').innerText()).includes(atTime(previous)))
  assert.match(await p.locator('.trade-period').innerText(), /6 of 288/i)
  await button(p, 'Balancing').click()
  assert.match(await p.locator('.stamp').innerText(), /Daily costs/)
  assert.match(await headline.innerText(), /grid operator spent/)
  await button(p, 'Network').click()
  assert.match(await headline.innerText(), /Cost of grid limits/)
  await p.close()
  console.info('Household examples, plain language guides, direction, prices and report dates passed')
}

async function resilience() {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  p.setDefaultTimeout(9000)
  p.on('pageerror', (err) => errors.push(err.message))
  await p.clock.install({ time: new Date() })
  await p.goto(base.href)
  await p.locator('.scene-Generation .station-row').first().waitFor()
  await checkRepositoryLink(p)
  assert.equal(await p.locator('nav>button').first().innerText(), 'Generation')
  assert.equal(await p.locator('nav [aria-current]').innerText(), 'Generation')
  const tour = button(p, 'Start auto tour')
  if (await tour.isVisible()) await tour.click()
  await p.clock.fastForward(31000)
  await p.locator('.scene-Flows .country-label.no').waitFor()
  await button(p, 'Voltz home').click()
  await p.locator('.scene-Generation').waitFor()
  await scene(p, 'Flows')
  await p.route('**/api/snapshot', (route) => route.abort('internetdisconnected'))
  await p.clock.fastForward(26000)
  await p.locator('.health.offline').waitFor()
  assert.equal(await p.locator('.country-label').count(), 7)
  await p.unroute('**/api/snapshot')
  await p.locator('.insight.notice').click()
  await p.locator('.health.live,.health.delayed').waitFor()
  const real = (await (await p.request.get(new URL('/api/snapshot', base).href)).json()) as Snapshot
  const grid = real.feeds.grid!
  const old = grid.data.filter((f) => Date.parse(f.time) < Date.now() - 3600000)
  assert.ok(old.length)
  await p.route('**/api/snapshot', (route) =>
    route.fulfill({
      json: { feeds: { grid: { updated: grid.updated, data: old } }, failed: ['market'] },
    }),
  )
  await p.reload()
  await p.locator('.health.delayed').waitFor()
  assert.equal(await p.locator('.import-badge b').textContent(), '—')
  await p.locator('.import-badge').click()
  await p.locator('.chapter .notice').waitFor()
  await close(p)
  assert.equal(await p.locator('.country-label').count(), 7)
  for (const name of [
    'Generation',
    'Demand',
    'Wind',
    'Reductions',
    'Costs',
    'Balancing',
    'Network',
    'Bills',
  ]) {
    if (['Reductions', 'Balancing', 'Network'].includes(name)) await button(p, name).click()
    else await scene(p, name)
    if (name === 'Reductions') assert.equal(await p.locator('.cable').count(), 0)
    assert.doesNotMatch(await p.locator('.monitor').innerText(), /NaN|undefined/)
  }
  await p.unroute('**/api/snapshot')
  await p.route('**/api/snapshot', (route) => route.fulfill({ json: { feeds: {}, failed: ['grid'] } }))
  await p.reload()
  await button(p, 'Try again').waitFor()
  await checkRepositoryLink(p)
  await p.close()
  const plain = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 675 },
  })
  await plain.goto(base.href)
  await checkRepositoryLink(plain)
  await plain.close()
  console.info('Homepage, GitHub link, tour, outage, retry, stale and missing feeds passed')
}

async function checkRepositoryLink(page: Page) {
  const repo = page.getByRole('link', { name: /GitHub/ })
  assert.equal(await repo.getAttribute('href'), 'https://github.com/DataRelic/voltz')
  assert.equal(await repo.getAttribute('rel'), 'noreferrer')
  await repo.click({ trial: true })
}
try {
  await historicalBills()
  await householdBills()
  await readings()
  await explainer()
  await main()
  await resilience()
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.error(errors.join('\n'))
  await browser.close()
}
