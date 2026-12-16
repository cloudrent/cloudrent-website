/**
 * The real Next.js build on a Vercel preview, served under www.cloudrent.me so it runs exactly as it
 * will in production (live mode). Every www.cloudrent.me request from the browser is fetched from the
 * preview instead; production www is only read, without a browser, for the SEO comparison. The GA4
 * collection endpoints are recorded and aborted (network.ts), so no hit reaches GA4.
 *
 * Needs a Vercel "Protection Bypass for Automation" secret; it is read from the environment and never
 * printed. Run (Ron):
 *   PREVIEW_URL=https://cloudrent-website-<id>-cloud-rent.vercel.app \
 *   VERCEL_AUTOMATION_BYPASS_SECRET=... \
 *   pnpm exec playwright test --config=playwright.ga4.config.ts tests/ga4/preview.ga4.spec.ts
 */
import { expect, request as playwrightRequest, test, type BrowserContext, type Page } from '@playwright/test'

import { PERSONAL, diagnosticsProblems, pageViews, quietPeriod, recordGoogle, waitForPageViews, type Recorder } from './network'

const PREVIEW_URL = process.env.PREVIEW_URL?.replace(/\/$/, '')
const BYPASS = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
const WWW = 'https://www.cloudrent.me'
const REFERRER = 'https://news.test/story?id=123'
const CAMPAIGN = '?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch'

test.skip(!PREVIEW_URL || !BYPASS, 'Set PREVIEW_URL and VERCEL_AUTOMATION_BYPASS_SECRET to run against a preview')

/** Analytics, advertising and session-recording requests. Fonts and images from Google hosts are not counted. */
const TRACKING = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|google\.[a-z.]+\/(g\/collect|ccm|pagead)|doubleclick\.net|googleadservices\.com|clarity\.ms/

async function servePreviewAsWww(context: BrowserContext): Promise<void> {
  await context.route(`${WWW}/**`, async (route) => {
    const req = route.request()
    const url = req.url().replace(WWW, PREVIEW_URL!)
    try {
      const response = await route.fetch({
        url,
        headers: { ...req.headers(), 'x-vercel-protection-bypass': BYPASS! },
        maxRedirects: 0,
      })
      const headers = response.headers()
      // A redirect from the preview names the preview host: point it back at www.
      if (headers.location) headers.location = headers.location.replace(PREVIEW_URL!, WWW)
      await route.fulfill({ response, headers })
    } catch {
      // Usually the page closed with a request in flight. Playwright's error text includes the
      // request headers, bypass secret included, so it is never rethrown or printed. A real
      // failure still shows: the request is aborted and the page's own checks fail.
      await route.abort('failed').catch(() => {})
    }
  })
}

let rec: Recorder
let tracking: string[]

test.beforeEach(async ({ context }) => {
  rec = await recordGoogle(context)
  tracking = []
  context.on('request', (r) => {
    if (TRACKING.test(r.url())) tracking.push(r.url())
  })
  await servePreviewAsWww(context)
})

test.afterEach(async ({ context }) => {
  await context.unrouteAll({ behavior: 'ignoreErrors' })
  expect(rec.forbidden).toEqual([])
  expect(diagnosticsProblems(rec)).toEqual([])
  for (const hit of rec.hits) expect(hit.raw, hit.raw).not.toMatch(PERSONAL)
  for (const u of tracking) expect(u).toMatch(/^https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-YRDCN8VZB6&l=crDataLayer$|\/g\/collect|^https:\/\/www\.googletagmanager\.com\/(td|a)\?/)
})

async function open(page: Page, path: string, referer?: string, waitUntil: 'networkidle' | 'load' = 'networkidle'): Promise<void> {
  await page.goto(`${WWW}${path}`, { waitUntil, ...(referer ? { referer } : {}) })
}

test('home page from a campaign: one page view, clean location, Switch links keep the campaign', async ({ page }) => {
  await open(page, `/${CAMPAIGN}&email=jane%40mail.test&fbclid=F1`, REFERRER)
  const views = await waitForPageViews(rec, 1)
  await quietPeriod()
  expect(pageViews(rec)).toHaveLength(1)
  expect(views[0].params.dl).toBe(`${WWW}/${CAMPAIGN}`)
  expect(views[0].params.dr).toBe('https://news.test/')
  expect(views[0].params.gcs).toBe('G101')
  expect(await page.evaluate(() => typeof (window as unknown as { dataLayer?: unknown }).dataLayer)).toBe('undefined')

  const switchLinks = await page.locator('a[href^="https://app.cloudrent.me/switch"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  for (const href of switchLinks) expect(href).toBe(`https://app.cloudrent.me/switch${CAMPAIGN}`)
})

test('unknown campaign values are dropped before GA4 and from the Switch links', async ({ page }) => {
  await open(page, '/?utm_source=jane.smith.gmail.com&utm_medium=email&utm_campaign=dec2026_switch&utm_id=jsmith1975', REFERRER)
  const views = await waitForPageViews(rec, 1)
  await quietPeriod()
  expect(pageViews(rec)).toHaveLength(1)
  expect(views[0].params.dl).toBe(`${WWW}/?utm_medium=email&utm_campaign=dec2026_switch`)
  for (const hit of rec.hits) expect(hit.raw).not.toMatch(/jane|smith|jsmith1975|utm_id/)
  const switchLinks = await page.locator('a[href^="https://app.cloudrent.me/switch"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  expect(switchLinks.length).toBeGreaterThan(0)
  for (const href of switchLinks) {
    expect(href).toBe('https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch')
  }
})

test('a visitor without a campaign gets the website referral Switch link', async ({ page }) => {
  await open(page, '/', 'https://www.google.com/')
  await page.locator('header a[href^="/pricing"]').first().click()
  await page.waitForURL(/\/pricing\/?$/)
  await page.goto(`${WWW}/`, { waitUntil: 'networkidle' })
  const switchLinks = await page.locator('a[href^="https://app.cloudrent.me/switch"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  expect(switchLinks.length).toBeGreaterThan(0)
  for (const href of switchLinks) {
    expect(href).toBe('https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch')
  }
})

test('client-side navigation through the real header: one page view per page', async ({ page }) => {
  await open(page, '/', REFERRER)
  await waitForPageViews(rec, 1)
  await page.locator('header a[href^="/pricing"]').first().click()
  await page.waitForURL(/\/pricing\/?$/)
  await waitForPageViews(rec, 2)
  await page.locator('header a[href^="/features"]').first().click()
  await page.waitForURL(/\/features\/?$/)
  await waitForPageViews(rec, 3)
  await quietPeriod()
  const views = pageViews(rec).map((h) => [h.params.dl, h.params.dr])
  expect(views).toEqual([
    [`${WWW}/`, 'https://news.test/'],
    [`${WWW}/pricing/`, `${WWW}/`],
    [`${WWW}/features/`, `${WWW}/`],
  ])
  for (const h of pageViews(rec)) expect(h.params.dt).toMatch(/CloudRent/)
  expect(rec.gtagLoads).toHaveLength(1)
})

test('search from the header: the page reloads without the tag and sends nothing', async ({ page }) => {
  await open(page, '/pricing/')
  await waitForPageViews(rec, 1)
  await quietPeriod()
  rec.clear()
  tracking.length = 0
  // The Search link sits in the top bar above <header>.
  const searchLink = page.locator('a[href^="/search"]:visible').first()
  expect(await searchLink.count(), 'the page has a visible search link').toBe(1)
  const reload = page.waitForEvent('load')
  await searchLink.click()
  await reload
  await page.waitForURL(/\/search\/?/)
  expect(await page.evaluate(() => window.__crGoogleTag?.tagLoaded)).toBe(false)
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(tracking).toEqual([])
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
  test(`no analytics request from ${path}`, async ({ page }) => {
    await open(page, path, REFERRER)
    await quietPeriod()
    expect(rec.hits).toEqual([])
    expect(tracking).toEqual([])
  })
}

test('Global Privacy Control: nothing loads and nothing is sent', async ({ page }) => {
  await page.addInitScript(`Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })`)
  await open(page, '/pricing/', REFERRER)
  await quietPeriod()
  expect(tracking).toEqual([])
})

test('the privacy page shows the analytics choice', async ({ page }) => {
  await open(page, '/privacy/')
  await expect(page.getByTestId('analytics-choice')).toContainText('Analytics is on in this browser.')
  for (const text of ['standard browser and device information', 'IP address', '_ga and _ga_YRDCN8VZB6', 'up to two years', 'selected public marketing pages on app.cloudrent.me', 'cr_analytics_optout', 'not what you wrote']) {
    await expect(page.getByTestId('analytics-choice')).toContainText(text)
  }
  await expect(page.getByRole('button', { name: 'Turn off analytics' })).toBeVisible()
})

test('forms still render (not submitted)', async ({ page }) => {
  await open(page, '/contact/')
  await expect(page.locator('input[type="email"]').first()).toBeVisible()
  await expect(page.locator('textarea').first()).toBeVisible()
  // The booking page keeps making requests, so it never goes network-idle.
  await open(page, '/demo/', undefined, 'load')
  // The page has no <main>: check its heading and that the booking calendar offers a day.
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/demo/i)
  await expect(page.getByRole('heading', { name: /\b20\d\d$/ }).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('button:not([disabled])').filter({ hasText: /^\d{1,2}$/ }).first()).toBeVisible({ timeout: 15_000 })
  await open(page, '/trial/', undefined, 'load')
  await expect(page.locator('a:visible, button:visible').filter({ hasText: /trial|start|get started/i }).first()).toBeVisible()
})

test('a preview host itself is a dry run: nothing loads or sends', async ({ page, context }) => {
  // The bypass header goes to the preview host only, never to any other host.
  await context.route(`${PREVIEW_URL}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-vercel-protection-bypass': BYPASS! } }).catch(() => route.abort('failed').catch(() => {})),
  )
  await page.goto(`${PREVIEW_URL}/pricing/`, { waitUntil: 'networkidle' })
  await quietPeriod()
  expect(tracking).toEqual([])
  const diag = await page.evaluate(() => window.__crGoogleTag)
  expect(diag?.mode).toBe('dryrun')
  expect(diag?.pageViews).toHaveLength(1)
})

/** Head metadata that search engines and link previews read. */
async function headMetadata(html: string): Promise<Record<string, string>> {
  const pick = (re: RegExp) => [...html.matchAll(re)].map((m) => m[0].replace(/\s+/g, ' ')).sort().join('\n')
  return {
    title: pick(/<title>[^<]*<\/title>/g),
    meta: pick(/<meta (?:name|property)="(?:description|robots|og:[^"]+|twitter:[^"]+)"[^>]*>/g),
    canonical: pick(/<link rel="canonical"[^>]*>/g),
    jsonLd: pick(/<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g),
  }
}

test('SEO metadata is unchanged from production', async () => {
  const prod = await playwrightRequest.newContext()
  const preview = await playwrightRequest.newContext({ extraHTTPHeaders: { 'x-vercel-protection-bypass': BYPASS! } })
  for (const path of ['/', '/pricing/', '/features/', '/contact/', '/demo/', '/equipment-rental-software/', '/posts/', '/privacy/']) {
    const [a, b] = await Promise.all([
      prod.get(`${WWW}${path}`).then((r) => r.text()),
      // A request error's text includes the headers: rethrow without the bypass secret.
      preview.get(`${PREVIEW_URL}${path}`).then((r) => r.text()).catch((e: Error) => {
        throw new Error(String(e?.message ?? e).replaceAll(BYPASS!, '[bypass secret]'))
      }),
    ])
    const prodMeta = await headMetadata(a)
    const previewMeta = await headMetadata(b.replaceAll(PREVIEW_URL!, WWW))
    expect(previewMeta, path).toEqual(prodMeta)
    expect(b).not.toMatch(/GTM-T74BM7NG|googletagmanager\.com\/gtm\.js|clarity\.ms/)
  }
})

test('tag scripts: production loads GTM, the preview loads only gtag.js (sizes recorded)', async ({ browser }) => {
  const measure = async (context: BrowserContext, url: string) => {
    const page = await context.newPage()
    let bytes = 0
    const requested = new Set<string>()
    page.on('request', (r) => {
      if (/googletagmanager\.com\/(gtm\.js|gtag\/js)/.test(r.url())) requested.add(r.url())
    })
    await page.goto(url, { waitUntil: 'networkidle' })
    await quietPeriod()
    // The recorder aborts gtm.js in the browser, so each tag script the page asked for is fetched
    // here instead, without running it, and its size counted.
    const fetcher = await playwrightRequest.newContext()
    for (const u of requested) bytes += (await (await fetcher.get(u)).body()).length
    await fetcher.dispose()
    const nav = await page.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
      return { domContentLoaded: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) }
    })
    await page.close()
    return { bytes, scripts: [...requested].map((u) => u.replace(/&.*$/, '')), ...nav }
  }
  const prodContext = await browser.newContext()
  await recordGoogle(prodContext) // production: block collection too
  const prod = await measure(prodContext, `${WWW}/pricing/`)
  await prodContext.close()
  // The test's own context serves the preview as www.
  const previewContext = await browser.newContext()
  await recordGoogle(previewContext)
  await servePreviewAsWww(previewContext)
  const preview = await measure(previewContext, `${WWW}/pricing/`)
  await previewContext.close()
  // Timings are for the record only: the preview is fetched through the test, so it is slower by design.
  console.log('third-party tag bytes and timings (ms):', JSON.stringify({ production: prod, preview }))
  // Recorded, not compared: gtag.js is larger than the paused GTM container on its own (16 Dec 2026:
  // 163,539 against 121,307 bytes compressed). The preview must load gtag.js for G-YRDCN8VZB6 and nothing else.
  expect(prod.scripts.some((u) => u.includes('gtm.js?id=GTM-T74BM7NG')), 'production loads GTM').toBe(true)
  expect(preview.scripts).toEqual(['https://www.googletagmanager.com/gtag/js?id=G-YRDCN8VZB6'])
})
