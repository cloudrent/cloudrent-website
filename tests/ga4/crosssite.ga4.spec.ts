/**
 * The analytics choice across both sites, in one browser: www.cloudrent.me (the website runtime, in
 * the harness) and app.cloudrent.me (a production-mode build of the app with
 * hotfix/analytics-allowlist, served from APP_DIST). Both run in live mode, decided by host.
 *
 * Nothing reaches Google Analytics. network.ts records and aborts every collection request and the
 * tag diagnostics beacon. The app's API and Supabase are aborted, reCAPTCHA is answered with a stub,
 * and service workers are blocked so every request passes through here.
 *
 * Build the app (placeholder settings, no .env file loaded), then run:
 *   cd ~/worktrees/hotfix-analytics-allowlist/client && VITE_API_URL=https://api.cloudrent.me/api \
 *     VITE_SUPABASE_URL=https://probe.supabase.co VITE_SUPABASE_ANON_KEY=probe-anon \
 *     VITE_RECAPTCHA_SITE_KEY=probe-site-key npx vite build --mode probe --outDir <dist>
 *   APP_DIST=<dist> npx playwright test --config=playwright.ga4.config.ts tests/ga4/crosssite.ga4.spec.ts
 */
import { existsSync } from 'node:fs'
import path from 'node:path'

import { expect, test, type BrowserContext, type Page } from '@playwright/test'

import { serveApp } from './appBuild'
import { WWW, open as openWww, serveSite } from './harness'
import { PERSONAL, diagnosticsProblems, quietPeriod, recordGoogle, type Hit, type Recorder } from './network'

const APP = 'https://app.cloudrent.me'
const APP_DIST = process.env.APP_DIST
const COOKIE = 'cr_analytics_optout'
const CAMPAIGN = '?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch'

test.skip(!APP_DIST || !existsSync(path.join(APP_DIST, 'index.html')), 'Set APP_DIST to a build of the app hotfix')
test.use({ serviceWorkers: 'block' })

let rec: Recorder
let context: BrowserContext

test.beforeEach(async ({ browser }) => {
  context = await browser.newContext({ serviceWorkers: 'block' })
  rec = await recordGoogle(context)
  await serveSite(context)
  await serveApp(context, APP_DIST!)
})

test.afterEach(async () => {
  // Nothing forbidden, nothing personal, no diagnostics beyond host and path; the only Google
  // requests are gtag.js, aborted collection and diagnostics, and the reCAPTCHA stub.
  expect(rec.forbidden).toEqual([])
  expect(diagnosticsProblems(rec)).toEqual([])
  for (const hit of rec.hits) expect(hit.raw, hit.raw).not.toMatch(PERSONAL)
  for (const u of rec.thirdParty) {
    expect(u).toMatch(/googletagmanager\.com\/gtag\/js\?id=G-YRDCN8VZB6|\/g\/collect|googletagmanager\.com\/(td|a)\?|www\.google\.com\/recaptcha\/|www\.gstatic\.com\/recaptcha\/|fonts\.(googleapis|gstatic)\.com/)
  }
  console.log(`collection requests recorded and aborted: ${rec.hits.length}; diagnostics aborted: ${rec.diagnostics.length}`)
  await context.close()
})

/** Page views GA4 would have received from a site (www or app), one per event. */
const views = (site: string) =>
  rec.hits.filter((h: Hit) => h.en === 'page_view' && (h.params.dl ?? '').startsWith(site) && !/(^|\.)google\.[a-z.]+$/.test(h.host))

async function waitFor(fn: () => boolean, ms = 15_000): Promise<void> {
  const until = Date.now() + ms
  while (Date.now() < until && !fn()) await new Promise((r) => setTimeout(r, 200))
}

async function openApp(page: Page, pathAndQuery = `/switch${CAMPAIGN}`): Promise<void> {
  await page.goto(`${APP}${pathAndQuery}`, { waitUntil: 'load' })
  await page.waitForFunction(() => (window as unknown as { __crGoogleTag?: unknown }).__crGoogleTag !== undefined)
  await page.locator('[data-analytics-choice]').waitFor()
}

const appChoice = (page: Page) => page.locator('[data-analytics-choice]').getAttribute('data-analytics-choice')

async function wwwCall(page: Page, fn: 'setAnalyticsOptOut', arg: boolean): Promise<void> {
  const reload = page.waitForEvent('load')
  await page.evaluate(([f, a]) => (window as unknown as { __ga: Record<string, (x: boolean) => void> }).__ga[f as string](a as boolean), [fn, arg] as const)
  await reload
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true)
}

const wwwChoice = (page: Page) =>
  page.evaluate(() => (window as unknown as { __ga: { getAnalyticsChoice: () => string } }).__ga.getAnalyticsChoice())

const shared = async () => (await context.cookies(APP)).filter((c) => c.name === COOKIE).map((c) => `${c.value} ${c.domain}`)

async function nav(page: Page, url: string): Promise<void> {
  await page.evaluate((u) => (window as unknown as { __nav: (u: string) => void }).__nav(u), url)
}

test('both sites measure without a choice (baseline)', async () => {
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)
  expect(views(APP).map((h) => h.params.dl)).toEqual([`${APP}/switch${CAMPAIGN}`])
  expect(await appChoice(app)).toBe('on')
  await expect(app.locator('[data-analytics-choice="on"]')).toContainText('with cookies shared with www.cloudrent.me')
  await expect(app.locator('[data-analytics-choice="on"] a')).toHaveAttribute('href', 'https://www.cloudrent.me/privacy/#analytics')
  const www = await context.newPage()
  await openWww(www, `${WWW}/pricing/`)
  await waitFor(() => views(WWW).length >= 1)
  expect(views(WWW)).toHaveLength(1)
})

test('opt out on the app: www sends nothing; turn back on on www: the app measures again', async () => {
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)
  const reload = app.waitForEvent('load')
  await app.getByRole('button', { name: 'Turn off analytics' }).click()
  await reload
  await app.locator('[data-analytics-choice="off"]').waitFor()
  await expect(app.locator('[data-analytics-choice="off"]')).toContainText('This choice also applies on www.cloudrent.me.')
  expect(await shared()).toEqual(['1 .cloudrent.me'])
  expect(await app.evaluate(() => localStorage.getItem('cr-analytics-consent'))).toBe('denied')
  expect((await context.cookies(APP)).filter((c) => c.name.startsWith('_ga'))).toEqual([])

  rec.clear()
  const www = await context.newPage()
  await openWww(www, `${WWW}/pricing/${CAMPAIGN}`)
  await nav(www, '/features/')
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(rec.gtagLoads).toEqual([])
  expect(await wwwChoice(www)).toBe('off')

  // Turn back on on www: "0" for both; a new app page measures and drops its old local opt-out.
  await wwwCall(www, 'setAnalyticsOptOut', false)
  expect(await shared()).toEqual(['0 .cloudrent.me'])
  await waitFor(() => views(WWW).length >= 1)
  const app2 = await context.newPage()
  await openApp(app2)
  await waitFor(() => views(APP).length >= 1)
  expect(views(APP)).toHaveLength(1)
  expect(await appChoice(app2)).toBe('on')
  expect(await app2.evaluate(() => localStorage.getItem('cr-analytics-consent'))).toBeNull()
})

test('opt out on www: the app sends nothing; turn back on on the app: www measures again', async () => {
  const www = await context.newPage()
  await openWww(www, `${WWW}/privacy/`)
  await waitFor(() => views(WWW).length >= 1)
  await wwwCall(www, 'setAnalyticsOptOut', true)
  expect(await shared()).toEqual(['1 .cloudrent.me'])

  rec.clear()
  const app = await context.newPage()
  await openApp(app)
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(rec.gtagLoads).toEqual([])
  expect(await appChoice(app)).toBe('off')
  expect(await app.evaluate(() => (window as unknown as { __crGoogleTag?: { consent: string } }).__crGoogleTag?.consent)).toBe('denied')
  // The app keeps its own copy too, so a cleared cookie does not undo the choice there.
  expect(await app.evaluate(() => localStorage.getItem('cr-analytics-consent'))).toBe('denied')

  const reload = app.waitForEvent('load')
  await app.getByRole('button', { name: 'Turn analytics back on' }).click()
  await reload
  await app.locator('[data-analytics-choice="on"]').waitFor()
  expect(await shared()).toEqual(['0 .cloudrent.me'])
  await waitFor(() => views(APP).length >= 1)
  expect(views(APP)).toHaveLength(1)

  const www2 = await context.newPage()
  await openWww(www2, `${WWW}/pricing/`)
  await waitFor(() => views(WWW).length >= 1)
  expect(views(WWW)).toHaveLength(1)
})

test('open tabs: opting out on the app stops a www tab that is already measuring', async () => {
  const www = await context.newPage()
  await openWww(www, `${WWW}/pricing/`)
  await waitFor(() => views(WWW).length >= 1)
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)

  const reload = app.waitForEvent('load')
  await app.getByRole('button', { name: 'Turn off analytics' }).click()
  await reload
  rec.clear()

  await www.bringToFront()
  await www.waitForFunction(() => (window as unknown as Record<string, unknown>)['ga-disable-G-YRDCN8VZB6'] === true, null, { timeout: 5_000 })
  await nav(www, '/features/')
  await nav(www, '/about/')
  await www.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(await wwwChoice(www)).toBe('off')
  expect((await context.cookies(WWW)).filter((c) => c.name.startsWith('_ga'))).toEqual([])
})

test('open tabs: opting out on www stops an app tab that is already measuring, and its notice updates', async () => {
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)
  expect(await appChoice(app)).toBe('on')

  const www = await context.newPage()
  await openWww(www, `${WWW}/privacy/`)
  await wwwCall(www, 'setAnalyticsOptOut', true)
  rec.clear()

  await app.bringToFront()
  await app.waitForFunction(() => (window as unknown as Record<string, unknown>)['ga-disable-G-YRDCN8VZB6'] === true, null, { timeout: 5_000 })
  await app.locator('[data-analytics-choice="off"]').waitFor({ timeout: 5_000 })
  expect(await app.evaluate(() => (window as unknown as { __crGoogleTag?: { consent: string } }).__crGoogleTag?.consent)).toBe('denied')
  await app.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await app.evaluate(() => (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag?.('event', 'probe_after_opt_out'))
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect((await context.cookies(APP)).filter((c) => c.name.startsWith('_ga'))).toEqual([])
})

test('open tabs: turning analytics back on elsewhere never restarts an open page; a new page measures', async () => {
  await context.addCookies([{ name: COOKIE, value: '1', domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' }])
  const www = await context.newPage()
  await openWww(www, `${WWW}/pricing/`)
  const app = await context.newPage()
  await openApp(app)
  expect(await appChoice(app)).toBe('off')

  // Back on, from the app.
  const reload = app.waitForEvent('load')
  await app.getByRole('button', { name: 'Turn analytics back on' }).click()
  await reload
  await waitFor(() => views(APP).length >= 1)
  await quietPeriod() // the app page's own hits, including the www.google.com copy, arrive before the clear
  rec.clear()

  // The www tab that opened with analytics off stays off until it loads again.
  await www.bringToFront()
  await www.waitForFunction(() => (window as unknown as { __ga: { getAnalyticsChoice: () => string } }).__ga.getAnalyticsChoice() === 'on')
  await nav(www, '/features/')
  await quietPeriod()
  expect(rec.hits.filter((h) => (h.params.dl ?? '').startsWith(WWW))).toEqual([])
  await www.reload()
  await www.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true)
  await waitFor(() => views(WWW).length >= 1)
  expect(views(WWW)).toHaveLength(1)

  // And the other way: an app tab that opened off stays off when www turns analytics back on.
  await context.addCookies([{ name: COOKIE, value: '1', domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' }])
  const app2 = await context.newPage()
  await openApp(app2)
  expect(await appChoice(app2)).toBe('off')
  const www2 = await context.newPage()
  await openWww(www2, `${WWW}/privacy/`)
  await wwwCall(www2, 'setAnalyticsOptOut', false)
  rec.clear()
  await app2.bringToFront()
  await app2.locator('[data-analytics-choice="on"]').waitFor({ timeout: 5_000 })
  await quietPeriod()
  expect(views(APP)).toEqual([])
  expect(rec.gtagLoads).toEqual([])
})

test('migration: an app opt-out made before the shared cookie still applies, and now reaches www', async () => {
  // A visitor who opted out on the app before this hotfix: localStorage only, no cookie.
  await context.addInitScript(() => {
    if (location.hostname === 'app.cloudrent.me' && !sessionStorage.getItem('seeded')) {
      localStorage.setItem('cr-analytics-consent', 'denied')
      sessionStorage.setItem('seeded', '1')
    }
  })
  const app = await context.newPage()
  await openApp(app)
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(await appChoice(app)).toBe('off')
  expect(await shared()).toEqual(['1 .cloudrent.me'])

  const www = await context.newPage()
  await openWww(www, `${WWW}/pricing/`)
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(await wwwChoice(www)).toBe('off')
})

test('migration: a cleared or expired shared cookie does not undo an opt-out', async () => {
  const www = await context.newPage()
  await openWww(www, `${WWW}/privacy/`)
  await wwwCall(www, 'setAnalyticsOptOut', true)
  const app = await context.newPage()
  await openApp(app)
  expect(await appChoice(app)).toBe('off')
  await context.clearCookies({ name: COOKIE })
  rec.clear()

  // Both sites still hold their own copy and write the cookie again.
  await openApp(app)
  expect(await appChoice(app)).toBe('off')
  expect(await shared()).toEqual(['1 .cloudrent.me'])
  await context.clearCookies({ name: COOKIE })
  await openWww(www, `${WWW}/pricing/`)
  await quietPeriod()
  expect(rec.hits).toEqual([])
  expect(await shared()).toEqual(['1 .cloudrent.me'])
})

for (const [name, setup] of [
  ['Global Privacy Control', `Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })`],
  ['Do Not Track', `Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' })`],
] as const) {
  test(`${name}: turning analytics back on (on either site) never overrides it`, async () => {
    await context.addInitScript(setup)
    await context.addCookies([{ name: COOKIE, value: '0', domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' }])
    const app = await context.newPage()
    await openApp(app)
    expect(await appChoice(app)).toBe('off_by_browser')
    expect(await app.locator('[data-analytics-choice] button').count()).toBe(0)

    const www = await context.newPage()
    await openWww(www, `${WWW}/pricing/`)
    expect(await wwwChoice(www)).toBe('off_by_browser')
    // Calling the control directly does nothing: no reload, no cookie change.
    await www.evaluate(() => (window as unknown as { __ga: { setAnalyticsOptOut: (off: boolean) => void } }).__ga.setAnalyticsOptOut(false))
    await nav(www, '/features/')
    await quietPeriod()
    expect(rec.hits).toEqual([])
    expect(rec.gtagLoads).toEqual([])
    expect(await shared()).toEqual(['0 .cloudrent.me'])
  })
}

/*
 * lead_submit after a cross-tab opt-out. The enquiry endpoints are answered here: the campaign is
 * open (GET) and the enquiry is accepted (POST, 202 { ok: true }), so no enquiry reaches the API or
 * the CRM. The values are the PERSONAL probe values, so any leak into a hit fails afterEach.
 */
const CAMPAIGN_API = 'https://api.cloudrent.me/api/public/campaigns/dec2026-switch'

async function mockEnquiry(onEnquiry: () => Promise<void> = async () => {}): Promise<string[]> {
  const posted: string[] = []
  await context.route(`${CAMPAIGN_API}/enquiry`, async (route) => {
    posted.push(route.request().postData() ?? '')
    await onEnquiry()
    await route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
  })
  await context.route(CAMPAIGN_API, (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ id: 'dec2026-switch', name: 'Switch Smarter', endsAt: '2027-01-31T13:00:00.000Z', open: true }),
    }),
  )
  return posted
}

async function fillEnquiry(page: Page): Promise<void> {
  await page.getByPlaceholder('Your name *').fill('Jane Smith')
  await page.getByPlaceholder('Company name *').fill('Probe Hire')
  await page.getByPlaceholder('Email address *').fill('jane.smith@example.com')
  await page.getByPlaceholder('Phone number *').fill('0412345678')
  await page.getByPlaceholder('Number of users *').fill('3')
  await page.locator('.cp-form select').first().selectOption({ index: 1 })
}

async function submitEnquiry(page: Page): Promise<void> {
  await page.locator('.cp-form-submit').click()
  await page.locator('.cp-form-done').waitFor({ timeout: 15_000 })
}

const leadDecisions = (page: Page) =>
  page.evaluate(() => (window as unknown as { __crGoogleTag?: { leadSubmit: string[] } }).__crGoogleTag?.leadSubmit ?? [])
const leadHits = () => rec.hits.filter((h) => h.en === 'lead_submit')

test('lead_submit: sent once for an accepted enquiry when analytics is on (control)', async () => {
  const posted = await mockEnquiry()
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)
  await fillEnquiry(app)
  await submitEnquiry(app)
  await waitFor(() => leadHits().length >= 1)
  await quietPeriod()
  expect(posted).toHaveLength(1)
  expect(await leadDecisions(app)).toEqual(['send'])
  expect(leadHits().filter((h) => !/(^|\.)google\.[a-z.]+$/.test(h.host))).toHaveLength(1)
  for (const h of leadHits()) {
    expect(Object.keys(h.params).filter((k) => k.startsWith('ep.') || k.startsWith('epn.')).sort()).toEqual(['ep.cr_campaign_id', 'ep.user_count_band'])
  }
})

test('lead_submit: suppressed after an opt-out on www in another tab', async () => {
  const posted = await mockEnquiry()
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)
  await fillEnquiry(app)

  const www = await context.newPage()
  await openWww(www, `${WWW}/privacy/`)
  await wwwCall(www, 'setAnalyticsOptOut', true)
  await quietPeriod()
  rec.clear()

  await app.bringToFront()
  await submitEnquiry(app)
  await quietPeriod()
  expect(posted).toHaveLength(1)
  expect(await leadDecisions(app)).toEqual(['not_tagged'])
  expect(rec.hits).toEqual([])
  expect(await app.evaluate(() => localStorage.getItem('cr-ga-lead-submit:dec2026-switch'))).toBeNull()
})

test('lead_submit: suppressed after an opt-out in another app tab', async () => {
  const posted = await mockEnquiry()
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)
  await fillEnquiry(app)

  const other = await context.newPage()
  await openApp(other, '/switch/terms')
  const reload = other.waitForEvent('load')
  await other.getByRole('button', { name: 'Turn off analytics' }).click()
  await reload
  await quietPeriod()
  rec.clear()

  await app.bringToFront()
  await submitEnquiry(app)
  await quietPeriod()
  expect(posted).toHaveLength(1)
  expect(await leadDecisions(app)).toEqual(['not_tagged'])
  expect(rec.hits).toEqual([])
})

test('lead_submit: suppressed when the opt-out lands while the enquiry is being sent', async () => {
  // The cookie is written by "another tab" between the click and the accepted response, so the
  // decision rests on the fresh check inside trackLeadSubmit (or the watcher, whichever runs first).
  const posted = await mockEnquiry(async () => {
    await context.addCookies([{ name: COOKIE, value: '1', domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' }])
  })
  const app = await context.newPage()
  await openApp(app)
  await waitFor(() => views(APP).length >= 1)
  await fillEnquiry(app)
  await quietPeriod()
  rec.clear()

  await submitEnquiry(app)
  await quietPeriod()
  expect(posted).toHaveLength(1)
  expect(await leadDecisions(app)).toEqual(['not_tagged'])
  expect(rec.hits).toEqual([])
  expect(await app.evaluate(() => (window as unknown as Record<string, unknown>)['ga-disable-G-YRDCN8VZB6'])).toBe(true)
})

test('the shared cookie is Secure, SameSite=Lax, Path=/, on .cloudrent.me, for 400 days, from both sites', async () => {
  const check = async (value: string) => {
    const [c] = (await context.cookies(APP)).filter((x) => x.name === COOKIE)
    expect(c).toMatchObject({ value, domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax', httpOnly: false })
    const days = (c.expires - Date.now() / 1000) / 86400
    expect(days).toBeGreaterThan(399)
    expect(days).toBeLessThanOrEqual(400)
  }
  const app = await context.newPage()
  await openApp(app)
  let reload = app.waitForEvent('load')
  await app.getByRole('button', { name: 'Turn off analytics' }).click()
  await reload
  await check('1')
  reload = app.waitForEvent('load')
  await app.getByRole('button', { name: 'Turn analytics back on' }).click()
  await reload
  await check('0')
  await context.clearCookies({ name: COOKIE })
  await app.evaluate(() => localStorage.clear())

  const www = await context.newPage()
  await openWww(www, `${WWW}/privacy/`)
  await wwwCall(www, 'setAnalyticsOptOut', true)
  await check('1')
  await wwwCall(www, 'setAnalyticsOptOut', false)
  await check('0')
})

/** Pages that must never load the tag or send anything, whatever the shared choice says. */
const APP_UNTAGGED = ['/', '/login', '/register', '/try', '/dashboard', '/rentals/1', '/customers', '/settings', '/switch-test', '/switchx']
const WWW_SENSITIVE = [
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
]

for (const state of ['no cookie', '0', '1'] as const) {
  test(`sensitive and untagged routes send nothing with the shared cookie at ${state}`, async () => {
    if (state !== 'no cookie') {
      await context.addCookies([{ name: COOKIE, value: state, domain: '.cloudrent.me', path: '/', secure: true, sameSite: 'Lax' }])
    }
    // Pages stay open, so anything they send late is still recorded.
    for (const p of APP_UNTAGGED) {
      const page = await context.newPage()
      await page.goto(`${APP}${p}?utm_source=google&utm_medium=cpc&utm_campaign=dec2026_switch`, { waitUntil: 'load' })
    }
    for (const p of WWW_SENSITIVE) {
      const page = await context.newPage()
      await openWww(page, `${WWW}${p}`)
    }
    await quietPeriod()
    expect(rec.hits).toEqual([])
    expect(rec.gtagLoads).toEqual([])
    expect(rec.diagnostics).toEqual([])
    expect((await context.cookies([APP, WWW])).filter((c) => c.name.startsWith('_ga'))).toEqual([])
    // The cookie is never changed by an unmeasured page.
    expect(await shared()).toEqual(state === 'no cookie' ? [] : [`${state} .cloudrent.me`])
  })
}
