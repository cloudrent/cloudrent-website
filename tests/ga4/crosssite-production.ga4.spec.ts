/**
 * Post-deployment check of the shared analytics choice across the live sites, www.cloudrent.me and
 * app.cloudrent.me, in one browser. Read-only: every GA4 collection request and diagnostics beacon is
 * recorded and aborted, Ads, GTM containers and Clarity are blocked, and no form is submitted. This
 * run creates no GA4 events. reCAPTCHA and Google Fonts load as they always do (unchanged).
 *
 * Run: CROSSSITE_PRODUCTION_CHECK=1 npx playwright test --config=playwright.ga4.config.ts tests/ga4/crosssite-production.ga4.spec.ts
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test'

import { PERSONAL, diagnosticsProblems, quietPeriod, recordGoogle, type Hit, type Recorder } from './network'

const WWW = 'https://www.cloudrent.me'
const APP = 'https://app.cloudrent.me'
const COOKIE = 'cr_analytics_optout'
const CAMPAIGN = '?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch'
const DISABLE = 'ga-disable-G-YRDCN8VZB6'

test.skip(process.env.CROSSSITE_PRODUCTION_CHECK !== '1', 'Set CROSSSITE_PRODUCTION_CHECK=1 to check both live sites')
test.use({ serviceWorkers: 'block' })

let rec: Recorder
let context: BrowserContext

test.beforeEach(async ({ browser }) => {
  context = await browser.newContext({ serviceWorkers: 'block' })
  rec = await recordGoogle(context)
})

test.afterEach(async () => {
  expect(rec.forbidden).toEqual([])
  expect(diagnosticsProblems(rec)).toEqual([])
  for (const hit of rec.hits) expect(hit.raw, hit.raw).not.toMatch(PERSONAL)
  for (const u of rec.thirdParty) {
    expect(u).toMatch(/googletagmanager\.com\/gtag\/js\?id=G-YRDCN8VZB6|\/g\/collect|googletagmanager\.com\/(td|a)\?|www\.google\.com\/recaptcha\/|www\.gstatic\.com\/recaptcha\/|fonts\.(googleapis|gstatic)\.com/)
  }
  console.log(`collection requests recorded and aborted: ${rec.hits.length}; diagnostics aborted: ${rec.diagnostics.length}`)
  await context.close()
})

const views = (site: string) =>
  rec.hits.filter((h: Hit) => h.en === 'page_view' && (h.params.dl ?? '').startsWith(site) && !/(^|\.)google\.[a-z.]+$/.test(h.host))
const fromSite = (site: string) => rec.hits.filter((h: Hit) => (h.params.dl ?? '').startsWith(site))
const shared = async () => (await context.cookies(APP)).filter((c) => c.name === COOKIE).map((c) => `${c.value} ${c.domain}`)

async function waitFor(fn: () => boolean, ms = 15_000): Promise<void> {
  const until = Date.now() + ms
  while (Date.now() < until && !fn()) await new Promise((r) => setTimeout(r, 200))
}

async function openApp(page: Page): Promise<void> {
  await page.goto(`${APP}/switch${CAMPAIGN}`, { waitUntil: 'load' })
  await page.locator('[data-analytics-choice]').waitFor()
}

async function openWww(page: Page, path: string): Promise<void> {
  await page.goto(`${WWW}${path}`, { waitUntil: 'load' })
}

async function clickAndReload(page: Page, name: string): Promise<void> {
  const reload = page.waitForEvent('load')
  await page.getByRole('button', { name }).click()
  await reload
}

test('opt out on www: the app sends nothing; back on on the app: both measure again', async () => {
  const www = await context.newPage()
  await openWww(www, '/privacy/')
  await waitFor(() => views(WWW).length >= 1)
  await clickAndReload(www, 'Turn off analytics')
  await expect(www.getByTestId('analytics-choice')).toContainText('Analytics is off in this browser.')
  expect(await shared()).toEqual(['1 .cloudrent.me'])
  await quietPeriod()
  rec.clear()

  const app = await context.newPage()
  await openApp(app)
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(rec.gtagLoads).toEqual([])
  expect(await app.locator('[data-analytics-choice]').getAttribute('data-analytics-choice')).toBe('off')

  await clickAndReload(app, 'Turn analytics back on')
  expect(await shared()).toEqual(['0 .cloudrent.me'])
  await waitFor(() => views(APP).length >= 1)
  expect(views(APP)).toHaveLength(1)
  const www2 = await context.newPage()
  await openWww(www2, '/pricing/')
  await waitFor(() => views(WWW).length >= 1)
  expect(views(WWW)).toHaveLength(1)
})

test('opt out on the app: www sends nothing, and an open www tab stops', async () => {
  const wwwOpen = await context.newPage()
  await openWww(wwwOpen, '/pricing/')
  await waitFor(() => views(WWW).length >= 1)
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)

  await clickAndReload(app, 'Turn off analytics')
  expect(await shared()).toEqual(['1 .cloudrent.me'])
  await quietPeriod()
  rec.clear()

  await wwwOpen.bringToFront()
  await wwwOpen.waitForFunction((flag) => (window as unknown as Record<string, unknown>)[flag] === true, DISABLE, { timeout: 5_000 })
  await wwwOpen.getByRole('link', { name: 'Features' }).first().click().catch(() => {})
  const www = await context.newPage()
  await openWww(www, '/features/')
  await quietPeriod()
  expect(fromSite(WWW)).toEqual([])
  expect(rec.hits).toEqual([])
})

test('opt out on www: an open app tab stops and its notice changes to off', async () => {
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)
  expect(await app.locator('[data-analytics-choice]').getAttribute('data-analytics-choice')).toBe('on')

  const www = await context.newPage()
  await openWww(www, '/privacy/')
  await clickAndReload(www, 'Turn off analytics')
  await quietPeriod()
  rec.clear()

  await app.bringToFront()
  await app.waitForFunction((flag) => (window as unknown as Record<string, unknown>)[flag] === true, DISABLE, { timeout: 5_000 })
  await app.locator('[data-analytics-choice="off"]').waitFor({ timeout: 5_000 })
  await app.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect((await context.cookies(APP)).filter((c) => c.name.startsWith('_ga'))).toEqual([])
})
