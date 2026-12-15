/**
 * The analytics runtime (src/analytics) in real Chromium with the real gtag.js, served on the
 * hostnames it decides by. Nothing reaches www.cloudrent.me: every request to it is answered here.
 * The GA4 collection endpoints are recorded and aborted (network.ts), so no hit reaches GA4.
 *
 * Each page is a small harness that does what the GoogleAnalytics component does: startAnalytics,
 * then trackRoute on the first render and after each client-side navigation (pushState).
 */
import { expect, test } from '@playwright/test'

import { OTHER, PREVIEW, WWW, open, serveSite } from './harness'
import { PERSONAL, diagnosticsProblems, pageViews, quietPeriod, recordGoogle, unexpectedGoogle, waitForPageViews, type Recorder } from './network'

const REFERRER = 'https://news.test/story?id=123&email=jane.smith%40mail.test#frag'
const CAMPAIGN_URL = 'https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch'

let rec: Recorder

test.beforeEach(async ({ context }) => {
  rec = await recordGoogle(context)
  await serveSite(context)
})

test.afterEach(() => {
  // Never, in any test: Google Ads, a GTM container or Clarity; and nothing personal sent to Google.
  expect(rec.forbidden).toEqual([])
  expect(diagnosticsProblems(rec)).toEqual([])
  expect(unexpectedGoogle(rec)).toEqual([])
  for (const hit of rec.hits) expect(hit.raw, hit.raw).not.toMatch(PERSONAL)
})

test('campaign landing: one page view with a clean location, origin-only referrer and no advertising', async ({ page }) => {
  await open(
    page,
    `${WWW}/?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch&utm_term=jane&email=jane.smith%40mail.test&token=secret123#access_token=abc`,
    REFERRER,
  )
  const views = await waitForPageViews(rec, 1)
  await quietPeriod()
  expect(pageViews(rec)).toHaveLength(1)
  const pv = views[0].params
  expect(pv.tid).toBe('G-YRDCN8VZB6')
  expect(pv.dl).toBe(`${WWW}/?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch`)
  expect(pv.dr).toBe('https://news.test/')
  expect(pv.dt).toBe('Harness /')
  // Consent state: advertising storage denied, analytics granted.
  expect(pv.gcs).toBe('G101')
  expect(pv).not.toHaveProperty('uid')
  expect(Object.keys(pv).filter((k) => /^(em|ep\.user|up\.)/.test(k))).toEqual([])

  // The address bar keeps only the approved parameters; the old window.dataLayer is never created.
  expect(page.url()).toBe(`${WWW}/?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch`)
  expect(await page.evaluate(() => typeof (window as unknown as { dataLayer?: unknown }).dataLayer)).toBe('undefined')
  expect(rec.gtagLoads).toEqual(['https://www.googletagmanager.com/gtag/js?id=G-YRDCN8VZB6&l=crDataLayer'])
  // Every Google request is the gtag.js load or a GA4 collection request.
  for (const u of rec.thirdParty) expect(u).toMatch(/googletagmanager\.com\/gtag\/js|\/g\/collect/)
  console.log('collection endpoints used:', [...new Set(rec.hits.map((h) => `${h.host} ${h.en}`))].join(', '))
})

test('client-side navigation: exactly one page view per page visit', async ({ page }) => {
  await open(page, `${WWW}/`, REFERRER)
  await waitForPageViews(rec, 1)
  const nav = (url: string, title?: string) =>
    page.evaluate(([u, t]) => (window as unknown as { __nav: (u: string, t?: string) => void }).__nav(u, t), [url, title] as const)

  await nav('/pricing/', 'Pricing | CloudRent Pro')
  await nav('/pricing/?ref=newsletter') // same page, new query: not a new visit
  await nav('/pricing/#plans') // same page, anchor: not a new visit
  await nav('/features/', 'Features | CloudRent Pro')
  await nav('/', 'CloudRent Pro')
  await waitForPageViews(rec, 4)
  await quietPeriod()

  const views = pageViews(rec).map((h) => [h.params.dl, h.params.dr, h.params.dt])
  expect(views).toEqual([
    [`${WWW}/`, 'https://news.test/', 'Harness /'],
    [`${WWW}/pricing/`, `${WWW}/`, 'Pricing | CloudRent Pro'],
    [`${WWW}/features/`, `${WWW}/`, 'Features | CloudRent Pro'],
    [`${WWW}/`, `${WWW}/`, 'CloudRent Pro'],
  ])
  expect(rec.gtagLoads).toHaveLength(1)
})

test('navigating to search from a measured page reloads without the tag and sends nothing', async ({ page }) => {
  await open(page, `${WWW}/pricing/`)
  await waitForPageViews(rec, 1)
  await quietPeriod()
  rec.clear()

  const reload = page.waitForEvent('load')
  await page.evaluate(() => (window as unknown as { __nav: (u: string) => void }).__nav('/search/?q=jane+smith'))
  await reload
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true)
  await quietPeriod()

  expect(rec.hits).toEqual([])
  expect(rec.thirdParty).toEqual([])
  expect(await page.evaluate(() => window.__crGoogleTag?.tagLoaded)).toBe(false)
  expect(page.url()).toBe(`${WWW}/search/?q=jane+smith`)
})

for (const sensitive of [
  '/admin/',
  '/admin/collections/users/1/',
  '/next/preview/?path=/pricing/&previewSecret=secret123',
  '/next/exit-preview/',
  '/api/booking/slots/?type=demo',
  '/search/?q=jane.smith%40mail.test',
  '/embed/demo/',
  '/embed/training/',
  '/links/',
  '/some-new-cms-page/',
]) {
  test(`no analytics request from ${sensitive}`, async ({ page }) => {
    await open(page, `${WWW}${sensitive}`, REFERRER)
    await quietPeriod()
    expect(rec.hits).toEqual([])
    expect(rec.thirdParty).toEqual([])
  })
}

test('an unlisted page reached first, then a measured page: the tag starts there with this site as referrer', async ({ page }) => {
  await open(page, `${WWW}/search/?q=jane`, REFERRER)
  await page.evaluate(() => (window as unknown as { __nav: (u: string) => void }).__nav('/pricing/'))
  const views = await waitForPageViews(rec, 1)
  await quietPeriod()
  expect(pageViews(rec)).toHaveLength(1)
  expect(views[0].params.dl).toBe(`${WWW}/pricing/`)
  expect(views[0].params.dr).toBe(`${WWW}/`)
})

for (const [name, script] of [
  ['Global Privacy Control', `Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })`],
  ['Do Not Track', `Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' })`],
  ['a stored opt-out', `localStorage.setItem('cr-analytics-consent', 'denied')`],
] as const) {
  test(`${name}: nothing loads and nothing is sent`, async ({ page }) => {
    await page.addInitScript(script)
    await open(page, `${WWW}/pricing/`, REFERRER)
    await page.evaluate(() => (window as unknown as { __nav: (u: string) => void }).__nav('/features/'))
    await quietPeriod()
    expect(rec.hits).toEqual([])
    expect(rec.thirdParty).toEqual([])
    expect(await page.evaluate(() => window.__crGoogleTag?.consent)).toBe('denied')
  })
}

test('the opt-out control: turning analytics off stops the tag, clears its cookies and survives a reload', async ({ page, context }) => {
  await open(page, `${WWW}/privacy/`)
  await waitForPageViews(rec, 1)
  expect(await page.evaluate(() => (window as unknown as { __ga: { getAnalyticsChoice: () => string } }).__ga.getAnalyticsChoice())).toBe('on')
  await context.addCookies([{ name: '_ga', value: 'GA1.2.123.456', domain: '.cloudrent.me', path: '/' }])
  await quietPeriod()
  rec.clear()

  const reload = page.waitForEvent('load')
  await page.evaluate(() => (window as unknown as { __ga: { setAnalyticsOptOut: (off: boolean) => void } }).__ga.setAnalyticsOptOut(true))
  await reload
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true)
  await page.evaluate(() => (window as unknown as { __nav: (u: string) => void }).__nav('/pricing/'))
  await quietPeriod()

  expect(rec.hits).toEqual([])
  expect(rec.thirdParty).toEqual([])
  expect((await context.cookies(WWW)).filter((c) => c.name === '_ga' || c.name.startsWith('_ga_'))).toEqual([])
  expect(await page.evaluate(() => (window as unknown as { __ga: { getAnalyticsChoice: () => string } }).__ga.getAnalyticsChoice())).toBe('off')
})

const optOutCookie = async (context: import('@playwright/test').BrowserContext) =>
  (await context.cookies(WWW)).filter((c) => c.name === 'cr_analytics_optout')

test('the opt-out is shared with app.cloudrent.me: set on .cloudrent.me, honoured from either site, "0" on opt-in', async ({ page, context }) => {
  await open(page, `${WWW}/privacy/`)
  await waitForPageViews(rec, 1)
  await quietPeriod()
  rec.clear()

  // Opting out on www writes the shared cookie for the whole cloudrent.me domain.
  const off = page.waitForEvent('load')
  await page.evaluate(() => (window as unknown as { __ga: { setAnalyticsOptOut: (off: boolean) => void } }).__ga.setAnalyticsOptOut(true))
  await off
  const [cookie] = await optOutCookie(context)
  expect(cookie).toMatchObject({ value: '1', domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' })
  expect(cookie.expires - Date.now() / 1000).toBeGreaterThan(399 * 86400)
  expect((await context.cookies('https://app.cloudrent.me/switch')).map((c) => c.name)).toContain('cr_analytics_optout')

  // A visitor who opted out on the app (shared cookie only, no www localStorage) gets nothing on www.
  const fresh = await context.browser()!.newContext()
  const freshRec = await recordGoogle(fresh)
  await serveSite(fresh)
  await fresh.addCookies([{ name: 'cr_analytics_optout', value: '1', domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' }])
  const appOptedOut = await fresh.newPage()
  await open(appOptedOut, `${WWW}/?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch`)
  await quietPeriod()
  expect(freshRec.hits).toEqual([])
  expect(freshRec.thirdParty).toEqual([])
  expect(await appOptedOut.evaluate(() => (window as unknown as { __ga: { getAnalyticsChoice: () => string } }).__ga.getAnalyticsChoice())).toBe('off')
  await fresh.close()

  // Turning analytics back on records "0" for both sites.
  const on = page.waitForEvent('load')
  await page.evaluate(() => (window as unknown as { __ga: { setAnalyticsOptOut: (off: boolean) => void } }).__ga.setAnalyticsOptOut(false))
  await on
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true)
  expect((await optOutCookie(context)).map((c) => [c.value, c.domain])).toEqual([['0', '.cloudrent.me']])
  await waitForPageViews(rec, 1)
})

test('a Vercel preview runs a dry run: page views are recorded in the page, nothing loads or sends', async ({ page }) => {
  await open(page, `${PREVIEW}/pricing/?utm_source=google&email=jane%40mail.test`, REFERRER)
  await page.evaluate(() => (window as unknown as { __nav: (u: string) => void }).__nav('/features/'))
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(rec.thirdParty).toEqual([])
  const diag = await page.evaluate(() => window.__crGoogleTag)
  expect(diag?.mode).toBe('dryrun')
  expect(diag?.pageViews.map((p) => [p.page_location, p.page_referrer])).toEqual([
    [`${PREVIEW}/pricing/?utm_source=google`, 'https://news.test/'],
    [`${PREVIEW}/features/`, `${PREVIEW}/`],
  ])
})

test('any other host: off, no diagnostics, nothing sent', async ({ page }) => {
  await open(page, `${OTHER}/pricing/`, REFERRER)
  await quietPeriod()
  expect(rec.thirdParty).toEqual([])
  expect(await page.evaluate(() => typeof window.__crGoogleTag)).toBe('undefined')
})

test('Switch link: keeps the approved campaign UTMs across pages, and is the fixed link without a campaign', async ({ page, context }) => {
  await open(page, `${WWW}/?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch&fbclid=F1&email=jane%40mail.test`)
  await page.evaluate(() => (window as unknown as { __nav: (u: string) => void }).__nav('/pricing/'))
  const href = await page.evaluate(
    (u) => (window as unknown as { __ga: { getSwitchCampaignUrl: (u: string) => string } }).__ga.getSwitchCampaignUrl(u),
    CAMPAIGN_URL,
  )
  expect(href).toBe('https://app.cloudrent.me/switch?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch')

  const fresh = await context.newPage()
  await open(fresh, `${WWW}/pricing/`)
  const plain = await fresh.evaluate(
    (u) => (window as unknown as { __ga: { getSwitchCampaignUrl: (u: string) => string } }).__ga.getSwitchCampaignUrl(u),
    CAMPAIGN_URL,
  )
  expect(plain).toBe(CAMPAIGN_URL)
})

test('unknown campaign values never reach GA4, the address bar or the Switch link', async ({ page, context }) => {
  // Values the app's format rule would pass. Exact allowlist: approvedCampaignValues.ts.
  await open(page, `${WWW}/?utm_source=jane.smith.gmail.com&utm_medium=email&utm_campaign=dec2026_switch&utm_id=jsmith1975`, REFERRER)
  const views = await waitForPageViews(rec, 1)
  await quietPeriod()
  expect(pageViews(rec)).toHaveLength(1)
  expect(views[0].params.dl).toBe(`${WWW}/?utm_medium=email&utm_campaign=dec2026_switch`)
  expect(page.url()).toBe(`${WWW}/?utm_medium=email&utm_campaign=dec2026_switch`)
  for (const hit of rec.hits) expect(hit.raw).not.toMatch(/jane|smith|jsmith1975|utm_id/)
  const href = await page.evaluate(
    (u) => (window as unknown as { __ga: { getSwitchCampaignUrl: (u: string) => string } }).__ga.getSwitchCampaignUrl(u),
    CAMPAIGN_URL,
  )
  expect(href).toBe(CAMPAIGN_URL) // no approved utm_source, so not a campaign arrival

  const other = await context.newPage()
  await open(other, `${WWW}/pricing/?utm_source=Facebook&utm_medium=12-smith-st-brisbane&utm_campaign=cs_live_a1b2c3`)
  await waitForPageViews(rec, 2)
  await quietPeriod()
  expect(pageViews(rec)[1].params.dl).toBe(`${WWW}/pricing/`)
  for (const hit of rec.hits) expect(hit.raw).not.toMatch(/Facebook|smith|brisbane|cs_live/)
})

test('cookies match the privacy policy: _ga and _ga_YRDCN8VZB6 only, first-party, at most two years', async ({ page, context }) => {
  await open(page, `${WWW}/`)
  await waitForPageViews(rec, 1)
  const now = Date.now() / 1000
  const cookies = await context.cookies()
  console.log('analytics cookies:', cookies.map((c) => `${c.name} ${c.domain} ${Math.round((c.expires - now) / 86400)}d`).join(', '))
  expect(cookies.map((c) => c.name).sort()).toEqual(['_ga', '_ga_YRDCN8VZB6'])
  for (const c of cookies) {
    expect(c.domain).toMatch(/^\.?cloudrent\.me$|^www\.cloudrent\.me$/)
    expect(c.expires - now).toBeLessThanOrEqual(2 * 366 * 86400)
  }
})
