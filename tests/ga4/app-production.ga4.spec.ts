/**
 * Post-deployment check of the app hotfix (hotfix/analytics-allowlist) on app.cloudrent.me, run before
 * the website goes live. Read-only: every GA4 collection request and diagnostics beacon is recorded and
 * aborted, Ads, GTM containers and Clarity are blocked, and no form is submitted. This run creates no
 * GA4 events. reCAPTCHA loads as it always does (unchanged).
 *
 * Run: APP_PRODUCTION_CHECK=1 npx playwright test --config=playwright.ga4.config.ts tests/ga4/app-production.ga4.spec.ts
 * Before the deploy, the same checks run against a local build: APP_PRODUCTION_CHECK=1 APP_DIST=<dist> ...
 * (see crosssite.ga4.spec.ts for the build command); then reCAPTCHA is a stub and the API is aborted.
 */
import { expect, test, type Page } from '@playwright/test'

import { serveApp } from './appBuild'
import { PERSONAL, diagnosticsProblems, quietPeriod, recordGoogle, type Recorder } from './network'

const APP = 'https://app.cloudrent.me'
const COOKIE = 'cr_analytics_optout'
const CAMPAIGN = '?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch'

test.skip(process.env.APP_PRODUCTION_CHECK !== '1', 'Set APP_PRODUCTION_CHECK=1 to check the app after the hotfix deploy')
test.use({ serviceWorkers: 'block' })

let rec: Recorder

test.beforeEach(async ({ context }) => {
  rec = await recordGoogle(context)
  if (process.env.APP_DIST) await serveApp(context, process.env.APP_DIST)
})

test.afterEach(() => {
  expect(rec.forbidden).toEqual([])
  expect(diagnosticsProblems(rec)).toEqual([])
  for (const hit of rec.hits) expect(hit.raw, hit.raw).not.toMatch(PERSONAL)
  for (const u of rec.thirdParty) {
    expect(u).toMatch(/googletagmanager\.com\/gtag\/js\?id=G-YRDCN8VZB6|\/g\/collect|googletagmanager\.com\/(td|a)\?|www\.google\.com\/recaptcha\/|www\.gstatic\.com\/recaptcha\/|fonts\.(googleapis|gstatic)\.com/)
  }
  console.log(`collection requests recorded and aborted: ${rec.hits.length}; diagnostics aborted: ${rec.diagnostics.length}`)
})

const appViews = () => rec.hits.filter((h) => h.en === 'page_view' && !/(^|\.)google\.[a-z.]+$/.test(h.host))

async function openSwitch(page: Page, query = CAMPAIGN): Promise<void> {
  await page.goto(`${APP}/switch${query}`, { waitUntil: 'load' })
  await page.locator('[data-analytics-choice]').waitFor()
}

async function waitForViews(count: number): Promise<void> {
  const until = Date.now() + 15_000
  while (Date.now() < until && appViews().length < count) await new Promise((r) => setTimeout(r, 200))
}

test('/switch: one clean page view; the notice names the shared cookies and links the policy', async ({ page }) => {
  await openSwitch(page, `${CAMPAIGN}&email=jane%40mail.test&utm_id=x1`)
  await waitForViews(1)
  await quietPeriod()
  expect(appViews()).toHaveLength(1)
  expect(appViews()[0].params).toMatchObject({ tid: 'G-YRDCN8VZB6', dl: `${APP}/switch${CAMPAIGN}`, gcs: 'G101', npa: '1' })
  await expect(page.locator('[data-analytics-choice="on"]')).toContainText('with cookies shared with www.cloudrent.me')
  await expect(page.locator('[data-analytics-choice="on"] a')).toHaveAttribute('href', 'https://www.cloudrent.me/privacy/#analytics')
})

test('/switch: unknown campaign values are dropped (exact allowlist)', async ({ page }) => {
  await openSwitch(page, '?utm_source=jane.smith.gmail.com&utm_medium=email&utm_campaign=dec2026_switch')
  await waitForViews(1)
  expect(appViews()[0].params.dl).toBe(`${APP}/switch?utm_medium=email&utm_campaign=dec2026_switch`)
  for (const hit of rec.hits) expect(hit.raw).not.toMatch(/jane|smith/)
})

test('/switch: a www opt-out (shared cookie) is honoured', async ({ page, context }) => {
  await context.addCookies([{ name: COOKIE, value: '1', domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' }])
  await openSwitch(page)
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(rec.gtagLoads).toEqual([])
  await expect(page.locator('[data-analytics-choice="off"]')).toContainText('This choice also applies on www.cloudrent.me.')
})

test('/switch: an opt-out made before the hotfix (localStorage) is kept and shared', async ({ page, context }) => {
  await context.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('cr-analytics-consent', 'denied')
      sessionStorage.setItem('seeded', '1')
    }
  })
  await openSwitch(page)
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect((await context.cookies(APP)).filter((c) => c.name === COOKIE).map((c) => [c.value, c.domain])).toEqual([['1', '.cloudrent.me']])
})

test('/switch: the buttons write the shared choice ("1" off, "0" back on)', async ({ page, context }) => {
  await openSwitch(page)
  await waitForViews(1)
  const off = page.waitForEvent('load')
  await page.getByRole('button', { name: 'Turn off analytics' }).click()
  await off
  await page.locator('[data-analytics-choice="off"]').waitFor()
  expect((await context.cookies(APP)).filter((c) => c.name === COOKIE).map((c) => [c.value, c.domain])).toEqual([['1', '.cloudrent.me']])
  expect((await context.cookies(APP)).filter((c) => c.name.startsWith('_ga'))).toEqual([])
  const on = page.waitForEvent('load')
  await page.getByRole('button', { name: 'Turn analytics back on' }).click()
  await on
  await page.locator('[data-analytics-choice="on"]').waitFor()
  expect((await context.cookies(APP)).filter((c) => c.name === COOKIE).map((c) => [c.value, c.domain])).toEqual([['0', '.cloudrent.me']])
})

test('/switch with Global Privacy Control: nothing loads, even with "0"', async ({ page, context }) => {
  await context.addCookies([{ name: COOKIE, value: '0', domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' }])
  await page.addInitScript(`Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })`)
  await openSwitch(page)
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(rec.gtagLoads).toEqual([])
  expect(await page.locator('[data-analytics-choice] button').count()).toBe(0)
})

for (const path of ['/', '/login', '/register', '/try']) {
  test(`untagged app page sends nothing: ${path}`, async ({ page }) => {
    await page.goto(`${APP}${path}${CAMPAIGN}`, { waitUntil: 'load' })
    await quietPeriod()
    expect(rec.hits).toEqual([])
    expect(rec.gtagLoads).toEqual([])
  })
}
