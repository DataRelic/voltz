import { strict as assert } from 'node:assert'
import { chromium } from 'playwright-core'
import axe from 'axe-core'
declare global {
  interface Window {
    axe: typeof axe
  }
}

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/')
const browser = await chromium.launch()
const violations: string[] = []
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(10000)
  await page.goto(new URL('#flows', base).href)
  await page.waitForSelector('.monitor')
  await page.evaluate(axe.source)
  for (const name of [
    'Flows',
    'Flows guide',
    'Generation',
    'Generation guide',
    'Demand',
    'Demand guide',
    'Wind',
    'Wind guide',
    'Reductions',
    'Wind payments',
    'Costs',
    'Costs guide',
    'Balancing',
    'Balancing guide',
    'Network',
    'Network guide',
    'Bills',
    'Bills guide',
    'UK spending',
    'Bill usage entry',
    'Household with gas',
    'Gas usage entry',
    'Imports',
    'Grid limits',
    'Your bill',
    'Decisions',
    'Sources',
    'History',
    'Share this hour',
    'Privacy and credits',
  ]) {
    if (name.endsWith(' guide')) {
      await page.getByRole('button', { name: 'What does this figure mean?' }).click()
    } else if (name === 'UK spending') {
      await page.locator('.survey-link').click()
    } else if (name === 'Household with gas') {
      await page.getByLabel('Include mains gas').check()
    } else if (name === 'Bill usage entry' || name === 'Gas usage entry') {
      await page.locator('.bill-bottom button').click()
      if (name === 'Gas usage entry')
        await page.getByRole('button', { name: 'Mains gas', exact: true }).click()
      const entry = page.getByRole('button', { name: 'Enter my kWh for each period' })
      if (!(await entry.count())) {
        await page.keyboard.press('Escape')
        continue
      }
      await entry.click()
    } else if (name === 'Wind payments') {
      const amount = page.locator('.cut-payment')
      if (!(await amount.count())) continue
      await amount.click()
      await page.locator('dialog summary').click()
    } else if (name === 'History') {
      await page.keyboard.press('Escape')
      await page.locator('.history-trigger').click()
      await page.locator('.history-plot').waitFor()
    } else if (name === 'Privacy and credits') {
      await page.goto(new URL('/about.html', base).href)
      await page.evaluate(axe.source)
    } else if (name === 'Share this hour') {
      await page.keyboard.press('Escape')
      await page.locator('footer .share-trigger').click()
      await page.locator('.share-preview[aria-busy="false"],.share-empty').waitFor()
      if (await page.locator('dialog summary').count()) await page.locator('dialog summary').click()
    } else if (name === 'Sources') {
      await page.keyboard.press('Escape')
      await page.locator('.sources-button').click()
    } else if (name === 'Imports') {
      await page.locator('.import-badge').click()
      if (await page.locator('dialog summary').count()) await page.locator('dialog summary').click()
    } else if (['Grid limits', 'Your bill', 'Decisions'].includes(name))
      await page.locator('dialog .tabs button').filter({ hasText: name }).click()
    else if (['Reductions', 'Balancing', 'Network'].includes(name))
      await page.locator('.tabs button').filter({ hasText: name }).click()
    else await page.locator('nav>button').filter({ hasText: name }).click()
    await page.evaluate(() => document.fonts.ready)
    const result = await page.evaluate(async () => {
      const engine = window.axe
      const audit = await engine.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
      })
      return audit.violations.map(
        (v) =>
          v.id + ' ' + v.nodes.map((n) => n.target[0]).join(', ') + ' ' + v.nodes[0].failureSummary,
      )
    })
    violations.push(...result.map((v) => name + ' ' + v))
    console.info(name, result.length + ' violations')
    if (
      name === 'Wind payments' ||
      name === 'UK spending' ||
      name.endsWith(' usage entry') ||
      name.endsWith(' guide')
    )
      await page.keyboard.press('Escape')
  }
  assert.deepEqual(violations, [])
} finally {
  await browser.close()
}
