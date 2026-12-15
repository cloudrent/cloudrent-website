/**
 * The analytics runtime (src/analytics) in real Chromium with the real gtag.js, served on the
 * hostnames it decides by. Nothing reaches www.cloudrent.me: every request to it is answered here.
 * The GA4 collection endpoints are recorded and aborted (network.ts), so no hit reaches GA4.
 *
 * Each page is a small harness that does what the GoogleAnalytics component does: startAnalytics,
 * then trackRoute on the first render and after each client-side navigation (pushState).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import ts from 'typescript'

import { PERSONAL, pageViews, quietPeriod, recordGoogle, unexpectedGoogle, waitForPageViews, type Recorder } from './network'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const WWW = 'https://www.cloudrent.me'
const PREVIEW = 'https://cloudrent-website-ga4test-cloud-rent.vercel.app'
const OTHER = 'https://marketing.cloudrent.test'
const REFERRER = 'https://news.test/story?id=123&email=jane.smith%40mail.test#frag'
const CAMPAIGN_URL = 'https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch'

/** A module from src/analytics, transpiled to plain JavaScript with its imports pointed back here. */
function moduleSource(name: string): string {
  const file = path.join(ROOT, 'src/analytics', `${name}.ts`)
  const out = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText
  return out.replace(/from '\.\/([A-Za-z]+)'/g, "from '/__ga4/$1'")
}

function harness(pathname: string): string {
  return `<!doctype html><html><head><title>Harness ${pathname}</title></head><body>
<a id="switch">Switch</a>
<script type="module">
import * as ga from '/__ga4/googleAnalytics';
window.__ga = ga;
window.__nav = (url, title) => {
  history.pushState(null, '', url);
  document.title = title || ('Harness ' + url);
  ga.trackRoute(new URL(url, location.href).pathname);
};
ga.startAnalytics();
ga.trackRoute(location.pathname);
ga.trackRoute(location.pathname); // React strict mode runs effects twice in development
window.__ready = true;
</script></body></html>`
}

async function serveSite(context: BrowserContext): Promise<void> {
  for (const origin of [WWW, PREVIEW, OTHER]) {
    await context.route(`${origin}/**`, async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname.startsWith('/__ga4/')) {
        const name = url.pathname.slice('/__ga4/'.length)
        if (!['googleAnalytics', 'googleTagPolicy', 'wwwAnalyticsPolicy'].includes(name)) return route.fulfill({ status: 404 })
        return route.fulfill({ contentType: 'text/javascript', body: moduleSource(name) })
      }
      return route.fulfill({ contentType: 'text/html', body: harness(url.pathname) })
    })
  }
}

async function open(page: Page, url: string, referer?: string): Promise<void> {
  await page.goto(url, referer ? { referer } : undefined)
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true)
}

let rec: Recorder

test.beforeEach(async ({ context }) => {
  rec = await recordGoogle(context)
  await serveSite(context)
})

test.afterEach(() => {
  // Never, in any test: Google Ads, a GTM container or Clarity; and nothing personal sent to Google.
  expect(rec.forbidden).toEqual([])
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
