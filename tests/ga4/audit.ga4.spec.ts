/**
 * Read-only network audit of every request the Google tag makes, automatic parameters included:
 * the website runtime (served by harness.ts) and the production CloudRent app (app.cloudrent.me),
 * which is only loaded, never changed, and no form is touched. Every collection endpoint, including
 * www.google.com/g/collect, is recorded and aborted (network.ts), so nothing reaches Google Analytics.
 *
 * A probe cookie is set on .google.com first, so the audit shows whether a collection request would
 * carry the visitor's Google cookies. Cookie and header values are never printed, only names.
 *
 *   pnpm exec playwright test --config=playwright.ga4.config.ts tests/ga4/audit.ga4.spec.ts
 */
import { expect, test, type BrowserContext, type Request } from '@playwright/test'

import { WWW, open, serveSite } from './harness'
import { PERSONAL, isCollection, isTagDiagnostics, quietPeriod, recordGoogle } from './network'

const APP = 'https://app.cloudrent.me'
/** Tag loads and collection: Google tag, GTM, GA4, Ads, Clarity. */
const TRACKING = /googletagmanager\.com|google-analytics\.com|analytics\.google\.com|google\.[a-z.]+\/(g\/collect|ccm|pagead)|doubleclick\.net|googleadservices\.com|clarity\.ms/
const WEBSITE_SWITCH_LINK = '?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch'

interface Captured {
  host: string
  path: string
  params: Record<string, string>[]
  headerNames: string[]
  cookieNames: string[]
}

/** Records every request to a Google or Clarity host, in full, before network.ts aborts it. */
async function capture(context: BrowserContext): Promise<Captured[]> {
  const out: Captured[] = []
  context.on('request', async (request: Request) => {
    const url = new URL(request.url())
    if (!/google|doubleclick|clarity/.test(url.hostname)) return
    const headers = await request.allHeaders().catch(() => ({}) as Record<string, string>)
    const shared = Object.fromEntries(url.searchParams)
    const lines = (request.postData() ?? '').split(/\r?\n/).filter((l) => l.trim() !== '')
    out.push({
      host: url.hostname,
      path: url.pathname,
      params: lines.length ? lines.map((l) => ({ ...shared, ...Object.fromEntries(new URLSearchParams(l)) })) : [shared],
      headerNames: Object.keys(headers).sort(),
      cookieNames: (headers.cookie ?? '')
        .split(';')
        .map((c) => c.split('=')[0].trim())
        .filter(Boolean)
        .sort(),
    })
  })
  return out
}

async function probeGoogleCookie(context: BrowserContext): Promise<void> {
  await context.addCookies([
    { name: 'CR_AUDIT_PROBE', value: '1', domain: '.google.com', path: '/', secure: true, sameSite: 'None' },
  ])
}

function report(label: string, captured: Captured[]): void {
  const lines = [`==== ${label}: ${captured.length} Google requests`]
  for (const c of captured) {
    const kind = isCollection(new URL(`https://${c.host}${c.path}`)) || isTagDiagnostics(new URL(`https://${c.host}${c.path}`)) ? 'COLLECTION (aborted)' : 'LOAD'
    lines.push(`-- ${kind} ${c.host}${c.path}`)
    lines.push(`   request headers: ${c.headerNames.join(', ')}`)
    lines.push(`   cookies attached: ${c.cookieNames.length ? c.cookieNames.join(', ') : '(none)'}`)
    if (kind === 'LOAD') {
      lines.push(`   query: ${JSON.stringify(c.params[0])}`)
      continue
    }
    for (const p of c.params) {
      lines.push(`   event ${p.en}:`)
      for (const key of Object.keys(p).sort()) lines.push(`     ${key}=${p[key]}`)
    }
  }
  console.log(lines.join('\n'))
}

function collectionEvents(captured: Captured[]): Record<string, string>[] {
  return captured.filter((c) => isCollection(new URL(`https://${c.host}${c.path}`))).flatMap((c) => c.params)
}

/**
 * Keys that would carry a user id, user-provided data (em: hashed email, phone, address; ecid) or
 * custom user or event values. Not _eu: that is gtag's feature-usage bitmask (AAAAAAQ on every hit).
 */
const PERSONAL_KEYS = /^(uid$|user_id$|em$|_em$|ecid$|up\.|upn\.|ep\.|epn\.)/

test('website runtime: every automatic parameter, header and cookie the Google tag sends', async ({ context, page }) => {
  await recordGoogle(context)
  await serveSite(context)
  await probeGoogleCookie(context)
  const captured = await capture(context)
  await open(
    page,
    `${WWW}/?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch&email=jane.smith%40mail.test&token=secret123`,
    'https://news.test/story?id=123',
  )
  await page.evaluate(() => (window as unknown as { __nav: (u: string, t: string) => void }).__nav('/pricing/', 'Pricing | CloudRent Pro'))
  await quietPeriod()
  // Leaving the page flushes any engagement event.
  await page.goto('about:blank')
  await quietPeriod()
  report('www.cloudrent.me runtime', captured)

  const events = collectionEvents(captured)
  expect(events.filter((e) => e.en === 'page_view').length).toBeGreaterThanOrEqual(2)
  for (const e of events) {
    expect(Object.keys(e).filter((k) => PERSONAL_KEYS.test(k)), JSON.stringify(e)).toEqual([])
    expect(JSON.stringify(e)).not.toMatch(PERSONAL)
  }
})

test('production app: /switch from the website link, /switch/terms, untagged pages and opt-out', async ({ browser }) => {
  test.setTimeout(300_000)
  const visits: Array<{ label: string; path: string; referer?: string; gpc?: boolean; tagged: boolean }> = [
    { label: '/switch via the website Switch link', path: `/switch${WEBSITE_SWITCH_LINK}`, referer: `${WWW}/pricing/`, tagged: true },
    { label: '/switch/terms', path: '/switch/terms', tagged: true },
    { label: '/ (untagged)', path: '/', tagged: false },
    { label: '/login (untagged)', path: '/login', tagged: false },
    { label: '/register (untagged)', path: '/register', tagged: false },
    { label: '/try (untagged)', path: '/try', tagged: false },
    { label: '/switch with Global Privacy Control', path: '/switch', gpc: true, tagged: false },
  ]
  for (const visit of visits) {
    const context = await browser.newContext()
    await recordGoogle(context)
    await probeGoogleCookie(context)
    const captured = await capture(context)
    if (visit.gpc) await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })`)
    const page = await context.newPage()
    await page.goto(`${APP}${visit.path}`, { waitUntil: 'networkidle', ...(visit.referer ? { referer: visit.referer } : {}) })
    await quietPeriod()
    await page.goto('about:blank')
    await quietPeriod()
    report(`app.cloudrent.me ${visit.label}`, captured)

    const events = collectionEvents(captured)
    if (visit.tagged) {
      const views = events.filter((e) => e.en === 'page_view')
      expect(views.length, visit.label).toBeGreaterThanOrEqual(1)
      if (visit.path.includes('utm_source=website')) {
        for (const v of views) expect(v.dl).toBe(`${APP}/switch${WEBSITE_SWITCH_LINK}`)
      }
    } else {
      // Fonts and reCAPTCHA are reported above but are not analytics; no tag load or collection is allowed.
      const tracking = captured.map((c) => `${c.host}${c.path}`).filter((u) => TRACKING.test(u))
      expect(tracking, visit.label).toEqual([])
    }
    for (const e of events) {
      expect(Object.keys(e).filter((k) => PERSONAL_KEYS.test(k)), JSON.stringify(e)).toEqual([])
      expect(JSON.stringify(e)).not.toMatch(PERSONAL)
    }
    await context.close()
  }
})
