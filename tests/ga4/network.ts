import type { BrowserContext, Request } from '@playwright/test'

/**
 * The GA4 collection endpoints: (region1.)google-analytics.com, (region1.)analytics.google.com, and
 * /g/collect on www.google.com, where gtag.js sends a copy of each hit. Every request to them is
 * recorded and aborted.
 */
export function isCollection(url: URL): boolean {
  if (/(^|\.)google-analytics\.com$|(^|\.)analytics\.google\.com$/.test(url.hostname)) return true
  return /(^|\.)google\.[a-z.]+$/.test(url.hostname) && url.pathname.startsWith('/g/collect')
}

/**
 * gtag.js tag diagnostics, sampled by Google: googletagmanager.com/td (tag version, page host and
 * path) and googletagmanager.com/a (tag version and execution codes, no page). No client id and no
 * event. Not GA4 data, but they go to Google, so tests record and abort them like collection.
 */
export function isTagDiagnostics(url: URL): boolean {
  return url.hostname === 'www.googletagmanager.com' && (url.pathname === '/td' || url.pathname === '/a')
}

/** Hosts that must never be contacted: Google Ads, GTM containers and Clarity. */
const FORBIDDEN = [
  /googleadservices\.com/,
  /doubleclick\.net/,
  /google\.com\/(ccm|pagead)/,
  /googletagmanager\.com\/gtm\.js/,
  /googletagmanager\.com\/ns\.html/,
  /clarity\.ms/,
]

export interface Hit {
  /** Event name, from en. */
  en: string
  /** Which collection endpoint it was sent to. */
  host: string
  params: Record<string, string>
  raw: string
}

export interface Recorder {
  hits: Hit[]
  /** Every request to a Google, Ads or Clarity host, collection endpoints included. */
  thirdParty: string[]
  forbidden: string[]
  /** Tag diagnostics beacons, recorded and aborted. */
  diagnostics: string[]
  gtagLoads: string[]
  clear(): void
}

function parseHits(request: Request): Hit[] {
  const url = new URL(request.url())
  const shared = Object.fromEntries(url.searchParams)
  const body = request.postData() ?? ''
  // gtag.js batches events one per line, separated by \r\n.
  const lines = body.split(/\r?\n/).filter((l) => l.trim() !== '')
  const sets = lines.length ? lines.map((l) => ({ ...shared, ...Object.fromEntries(new URLSearchParams(l)) })) : [shared]
  const raw = `${request.url()}\n${body}`
  return sets.map((params) => ({ en: params.en ?? '', params, raw, host: url.hostname }))
}

/** Blocks and records the GA4 collection endpoints on this context, and watches every other Google request. */
export async function recordGoogle(context: BrowserContext): Promise<Recorder> {
  const rec: Recorder = {
    hits: [],
    thirdParty: [],
    forbidden: [],
    diagnostics: [],
    gtagLoads: [],
    clear() {
      this.hits.length = 0
      this.thirdParty.length = 0
      this.forbidden.length = 0
      this.diagnostics.length = 0
      this.gtagLoads.length = 0
    },
  }
  await context.route(
    (url) => isCollection(url),
    async (route) => {
      rec.hits.push(...parseHits(route.request()))
      await route.abort('blockedbyclient')
    },
  )
  await context.route(
    (url) => isTagDiagnostics(url),
    async (route) => {
      rec.diagnostics.push(route.request().url())
      await route.abort('blockedbyclient')
    },
  )
  await context.route(
    (url) => FORBIDDEN.some((re) => re.test(url.href)),
    async (route) => {
      rec.forbidden.push(route.request().url())
      await route.abort('blockedbyclient')
    },
  )
  context.on('request', (request) => {
    const u = request.url()
    if (/google|doubleclick|clarity/.test(new URL(u).hostname)) rec.thirdParty.push(u)
    if (/googletagmanager\.com\/gtag\/js/.test(u)) rec.gtagLoads.push(u)
  })
  return rec
}

/** Page views as GA4 receives them: one per event, whichever endpoints gtag.js copied it to. */
export const pageViews = (rec: Recorder) =>
  rec.hits.filter((h) => h.en === 'page_view' && !/(^|\.)google\.[a-z.]+$/.test(h.host))

/** Waits until `count` page views were recorded, or the timeout. */
export async function waitForPageViews(rec: Recorder, count: number, timeoutMs = 15_000): Promise<Hit[]> {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    if (pageViews(rec).length >= count) break
    await new Promise((r) => setTimeout(r, 200))
  }
  return pageViews(rec)
}

/** Long enough for gtag.js to load and flush a batch; used before asserting that nothing was sent. */
export const quietPeriod = () => new Promise((r) => setTimeout(r, 6_000))

/** Text that must never appear in anything sent to Google. */
export const PERSONAL = /jane|smith|probe|example\.com|%40|@|token|secret|access_token|previewsecret|0412345678/i

/** Every Google request must be the gtag.js load or a recorded and aborted collection request. */
export function unexpectedGoogle(rec: Recorder): string[] {
  return rec.thirdParty.filter(
    // Google Fonts (fonts.googleapis.com, fonts.gstatic.com) is not analytics. /dollar-offer/ has
    // imported it since before this work; it is a separate privacy review item, like reCAPTCHA.
    (u) =>
      !/^https:\/\/www\.googletagmanager\.com\/gtag\/js\?/.test(u) &&
      !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u) &&
      !isCollection(new URL(u)) &&
      !isTagDiagnostics(new URL(u)),
  )
}

/** A tag diagnostics beacon may carry the page host and path, never a query, fragment or anything personal. */
export function diagnosticsProblems(rec: Recorder): string[] {
  return rec.diagnostics.filter((u) => {
    const dl = new URL(u).searchParams.get('dl') ?? ''
    return PERSONAL.test(u) || /[?#]/.test(dl) || new URL(u).searchParams.has('cid')
  })
}
