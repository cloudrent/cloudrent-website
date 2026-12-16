/**
 * Post-deployment check of www.cloudrent.me (run after Ron deploys, read-only). Every GA4 collection
 * request is recorded and aborted (network.ts), and Google Ads, GTM containers and Clarity are
 * aborted, so this run creates no GA4 events. Forms are rendered and their settings read, never
 * submitted.
 *
 * Run: PRODUCTION_CHECK=1 npx playwright test --config=playwright.ga4.config.ts tests/ga4/production.ga4.spec.ts
 */
import { expect, request as playwrightRequest, test, type Page } from '@playwright/test'

import { PERSONAL, diagnosticsProblems, pageViews, quietPeriod, recordGoogle, unexpectedGoogle, waitForPageViews, type Recorder } from './network'

const WWW = 'https://www.cloudrent.me'
const REFERRER = 'https://news.test/story?id=123'
const CAMPAIGN = '?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch'
const DEFAULT_SWITCH = 'https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch'
const TRACKING = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|google\.[a-z.]+\/(g\/collect|ccm|pagead)|doubleclick\.net|googleadservices\.com|clarity\.ms/

test.skip(process.env.PRODUCTION_CHECK !== '1', 'Set PRODUCTION_CHECK=1 to check production after a deploy')

let rec: Recorder
let tracking: string[]

test.beforeEach(async ({ context }) => {
  rec = await recordGoogle(context)
  tracking = []
  context.on('request', (r) => {
    if (TRACKING.test(r.url())) tracking.push(r.url())
  })
})

test.afterEach(() => {
  // No GTM container, Google Ads or Clarity; only the gtag.js load and aborted GA4 collection; nothing personal.
  expect(rec.forbidden).toEqual([])
  expect(diagnosticsProblems(rec)).toEqual([])
  expect(unexpectedGoogle(rec)).toEqual([])
  for (const hit of rec.hits) expect(hit.raw, hit.raw).not.toMatch(PERSONAL)
  for (const u of tracking) expect(u).toMatch(/^https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-YRDCN8VZB6&l=crDataLayer$|\/g\/collect|^https:\/\/www\.googletagmanager\.com\/(td|a)\?/)
  console.log(`collection requests recorded and aborted: ${rec.hits.length}`)
})

async function open(page: Page, path: string, referer?: string, waitUntil: 'networkidle' | 'load' = 'networkidle'): Promise<void> {
  await page.goto(`${WWW}${path}`, { waitUntil, ...(referer ? { referer } : {}) })
}

const switchLinks = (page: Page) =>
  page.locator('a[href^="https://app.cloudrent.me/switch"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))

test('campaign landing: one clean page view; Switch links keep the campaign', async ({ page }) => {
  await open(page, `/${CAMPAIGN}&email=jane%40mail.test&fbclid=F1&utm_id=x1`, REFERRER)
  const views = await waitForPageViews(rec, 1)
  await quietPeriod()
  expect(pageViews(rec)).toHaveLength(1)
  expect(views[0].params).toMatchObject({ tid: 'G-YRDCN8VZB6', dl: `${WWW}/${CAMPAIGN}`, dr: 'https://news.test/', gcs: 'G101', npa: '1' })
  expect(page.url()).toBe(`${WWW}/${CAMPAIGN}`)
  const links = await switchLinks(page)
  expect(links.length).toBeGreaterThan(0)
  for (const href of links) expect(href).toBe(`https://app.cloudrent.me/switch${CAMPAIGN}`)
})

test('unknown campaign values are dropped', async ({ page }) => {
  await open(page, '/?utm_source=jane.smith.gmail.com&utm_medium=email&utm_campaign=dec2026_switch', REFERRER)
  const views = await waitForPageViews(rec, 1)
  expect(views[0].params.dl).toBe(`${WWW}/?utm_medium=email&utm_campaign=dec2026_switch`)
  for (const href of await switchLinks(page)) expect(href).toBe(DEFAULT_SWITCH)
})

test('a visitor without a campaign gets the website referral Switch link', async ({ page }) => {
  await open(page, '/', 'https://www.google.com/')
  await waitForPageViews(rec, 1)
  const links = await switchLinks(page)
  expect(links.length).toBeGreaterThan(0)
  for (const href of links) expect(href).toBe(DEFAULT_SWITCH)
})

test('client-side navigation: one page view per page, origin-only referrer', async ({ page }) => {
  await open(page, '/', REFERRER)
  await waitForPageViews(rec, 1)
  await page.locator('header a[href^="/pricing"]').first().click()
  await page.waitForURL(/\/pricing\/?$/)
  await waitForPageViews(rec, 2)
  await page.locator('header a[href^="/features"]').first().click()
  await page.waitForURL(/\/features\/?$/)
  await waitForPageViews(rec, 3)
  await quietPeriod()
  expect(pageViews(rec).map((h) => [h.params.dl, h.params.dr])).toEqual([
    [`${WWW}/`, 'https://news.test/'],
    [`${WWW}/pricing/`, `${WWW}/`],
    [`${WWW}/features/`, `${WWW}/`],
  ])
})

for (const path of [
  '/admin/',
  '/next/preview/?path=/pricing/&previewSecret=not-the-secret',
  '/api/booking/settings/?type=demo',
  '/search/?q=jane.smith%40mail.test',
  '/embed/demo/',
  '/embed/training/',
  '/links/',
  '/help/',
  '/dollar-offer/',
]) {
  test(`sensitive or unlisted route sends nothing: ${path}`, async ({ page }) => {
    await open(page, path, REFERRER)
    await quietPeriod()
    expect(rec.hits).toEqual([])
    expect(tracking).toEqual([])
  })
}

for (const [name, setup] of [
  ['Global Privacy Control', `Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })`],
  ['Do Not Track', `Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' })`],
] as const) {
  test(`${name}: nothing loads or sends`, async ({ page }) => {
    await page.addInitScript(setup)
    await open(page, `/pricing/${CAMPAIGN}`, REFERRER)
    await quietPeriod()
    expect(tracking).toEqual([])
  })
}

test('the shared opt-out cookie (set on www or the app): nothing loads or sends', async ({ page, context }) => {
  await context.addCookies([{ name: 'cr_analytics_optout', value: '1', domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' }])
  await open(page, `/pricing/${CAMPAIGN}`, REFERRER)
  await quietPeriod()
  expect(tracking).toEqual([])
})

test('the opt-out control turns analytics off and sets the shared cookie', async ({ page, context }) => {
  await open(page, '/privacy/')
  await waitForPageViews(rec, 1)
  await expect(page.getByTestId('analytics-choice')).toContainText('Analytics is on in this browser.')
  const reload = page.waitForEvent('load')
  await page.getByRole('button', { name: 'Turn off analytics' }).click()
  await reload
  await expect(page.getByTestId('analytics-choice')).toContainText('Analytics is off in this browser.')
  expect((await context.cookies(WWW)).filter((c) => c.name === 'cr_analytics_optout').map((c) => [c.value, c.domain])).toEqual([['1', '.cloudrent.me']])
  expect((await context.cookies(WWW)).filter((c) => c.name.startsWith('_ga'))).toEqual([])
  rec.clear()
  tracking.length = 0
  await open(page, '/features/')
  await quietPeriod()
  expect(tracking).toEqual([])
})

test('forms render and their settings load (nothing submitted)', async ({ page }) => {
  await open(page, '/contact/')
  await expect(page.locator('input[type="email"]').first()).toBeVisible()
  await expect(page.locator('textarea').first()).toBeVisible()
  // /demo/ keeps making requests (never network-idle) and has no <main>: check its heading and calendar.
  await open(page, '/demo/', undefined, 'load')
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/demo/i)
  await expect(page.getByRole('heading', { name: /\b20\d\d$/ }).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('button:not([disabled])').filter({ hasText: /^\d{1,2}$/ }).first()).toBeVisible({ timeout: 15_000 })
  await open(page, '/trial/', undefined, 'load')
  await expect(page.locator('a:visible, button:visible').filter({ hasText: /trial|start|get started/i }).first()).toBeVisible()
  const api = await playwrightRequest.newContext()
  const settings = await api.get(`${WWW}/api/booking/settings/?type=demo`)
  expect(settings.status()).toBe(200)
})

test('no GTM, Google Ads or Clarity in the served HTML', async () => {
  const api = await playwrightRequest.newContext()
  for (const path of ['/', '/pricing/', '/contact/', '/demo/', '/privacy/']) {
    const html = await (await api.get(`${WWW}${path}`)).text()
    expect(html, path).not.toMatch(/GTM-T74BM7NG|googletagmanager\.com\/gtm\.js|googletagmanager\.com\/ns\.html|AW-\d+|clarity\.ms/)
  }
})
