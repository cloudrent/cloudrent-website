/**
 * The only place the website loads Google Analytics: GA4 G-YRDCN8VZB6, loaded directly with gtag.js.
 * No Google Ads, GTM or Clarity. Rules: wwwAnalyticsPolicy.ts and the app mirror googleTagPolicy.ts.
 *
 * The GoogleAnalytics component (in the (frontend) and (landing) layouts only, never in draft mode)
 * calls trackRoute on the first render and on every route change. No React or Next imports here, so
 * the browser test (tests/ga4) loads this file as it is.
 *
 * - The tag loads the first time a document shows an allowlisted page, with consent not denied
 *   (Global Privacy Control, Do Not Track, or the visitor's stored opt-out).
 * - Before it loads: the address bar is cut to approved campaign values and a plain anchor,
 *   advertising storage, user data and personalisation are denied, Google signals and ad
 *   personalisation are off, and automatic page views are off.
 * - Each page visit sends exactly one page_view with a clean page_location, an origin-only
 *   page_referrer and the page's title.
 * - A document with the tag that reaches a route off the allowlist turns the tag off and reloads,
 *   so the unlisted page runs in a document without it.
 * - The tag uses its own data layer (crDataLayer). The old GTM pushes to window.dataLayer reach nothing.
 */
import {
  CONSENT_STORAGE_KEY,
  GA4_MEASUREMENT_ID,
  cleanHash,
  isAnalyticsConsentDenied,
  normalisePath,
  type AnalyticsMode,
} from './googleTagPolicy'
import {
  CAMPAIGN_UTM_STORAGE_KEY,
  campaignUtms,
  hasSharedOptOut,
  sharedOptOutCookie,
  isTrackedPath,
  originOnlyReferrer,
  pageViewDecision,
  switchCampaignUrl,
  wwwAnalyticsMode,
  wwwCleanRelativeUrl,
  wwwPageLocation,
} from './wwwAnalyticsPolicy'

export const DATA_LAYER_NAME = 'crDataLayer'
export const GTAG_SRC = `https://www.googletagmanager.com/gtag/js?id=${GA4_MEASUREMENT_ID}&l=${DATA_LAYER_NAME}`
const DISABLE_FLAG = `ga-disable-${GA4_MEASUREMENT_ID}`

interface PageFields {
  page_location: string
  page_referrer: string
  page_title: string
}

export interface TagDiagnostics {
  mode: AnalyticsMode
  consent: 'granted' | 'denied'
  tagLoaded: boolean
  loaded: string[]
  pageViews: PageFields[]
  reloads: number
}

declare global {
  interface Window {
    crDataLayer?: unknown[]
    __crGoogleTag?: TagDiagnostics
  }
}

let mode: AnalyticsMode | null = null
let diagnostics: TagDiagnostics | null = null
let gtag: ((...args: unknown[]) => void) | null = null
let lastPath: string | null = null
let routesSeen = 0
let leaving = false

function readStorage(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key)
  } catch {
    return null
  }
}

function writeStorage(storage: () => Storage, key: string, value: string): void {
  try {
    storage().setItem(key, value)
  } catch {
    // Storage blocked (private mode): the choice or campaign lasts for this page only.
  }
}

function browserSignals(): { globalPrivacyControl: unknown; doNotTrack: unknown } {
  const nav = navigator as Navigator & { globalPrivacyControl?: unknown }
  return {
    globalPrivacyControl: nav.globalPrivacyControl,
    doNotTrack: nav.doNotTrack ?? (window as unknown as { doNotTrack?: unknown }).doNotTrack,
  }
}

/**
 * The visitor's own choice: 'denied' when they turned analytics off here (localStorage) or on any
 * cloudrent.me site that shares the opt-out cookie (the app's public pages).
 */
function storedChoice(): string | null {
  if (hasSharedOptOut(document.cookie)) return 'denied'
  return readStorage(() => localStorage, CONSENT_STORAGE_KEY)
}

/** Sets or removes the opt-out cookie shared with app.cloudrent.me. */
function writeSharedOptOut(off: boolean): void {
  document.cookie = sharedOptOutCookie(window.location, off)
}

function consentDenied(): boolean {
  return isAnalyticsConsentDenied({ ...browserSignals(), stored: storedChoice() })
}

/** Keeps the approved campaign parameters a visitor arrived with, for the Switch link. First-party only. */
function rememberCampaign(): void {
  const utms = campaignUtms(window.location.search)
  if (utms) writeStorage(() => sessionStorage, CAMPAIGN_UTM_STORAGE_KEY, utms)
}

/** Decides the mode for this document. Safe to call more than once. */
export function startAnalytics(options: { override?: string | null } = {}): void {
  if (mode) return
  mode = wwwAnalyticsMode(window.location.hostname, options.override)
  rememberCampaign()
  // Keep a standing opt-out from expiring, and carry one made only here (localStorage) to the app.
  if (mode !== 'off' && storedChoice() === 'denied') writeSharedOptOut(true)
  diagnostics = { mode, consent: 'granted', tagLoaded: false, loaded: [], pageViews: [], reloads: 0 }
  if (mode !== 'off') window.__crGoogleTag = diagnostics
}

/** Cuts the address bar to the path, approved campaign values and a plain anchor. */
function cleanAddressBar(): void {
  const { pathname, search, hash } = window.location
  const clean = wwwCleanRelativeUrl({ pathname, search, hash })
  if (clean !== `${pathname}${search}${hash}`) window.history.replaceState(window.history.state, '', clean)
}

function defineGtag(dryRun: boolean): (...args: unknown[]) => void {
  const layer = (window[DATA_LAYER_NAME] = window[DATA_LAYER_NAME] || [])
  // gtag.js reads the arguments object itself, so this must not use rest parameters.
  return function gtagCall() {
    // eslint-disable-next-line prefer-rest-params
    const args = arguments as unknown as unknown[]
    layer.push(args)
    if (dryRun) console.info('[ga4 dry run]', ...Array.from(args))
  }
}

function currentPage(): PageFields {
  return {
    page_location: wwwPageLocation(window.location),
    // The first page of a document reports where the visitor came from; later pages come from this site.
    page_referrer: routesSeen <= 1 ? originOnlyReferrer(document.referrer) : `${window.location.origin}/`,
    page_title: document.title || 'CloudRent Pro',
  }
}

function loadTag(): void {
  if (!diagnostics || diagnostics.tagLoaded) return
  const dryRun = mode === 'dryrun'
  gtag = defineGtag(dryRun)
  // Before 'js' and 'config': no advertising storage, user data or personalisation.
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'granted',
  })
  gtag('set', 'ads_data_redaction', true)
  gtag('js', new Date())
  const page = currentPage()
  gtag('set', page)
  gtag('config', GA4_MEASUREMENT_ID, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    ...page,
  })
  diagnostics.tagLoaded = true
  diagnostics.loaded.push(GTAG_SRC)

  // A fragment change does not go through Next's router. Clean it before the tag can read it.
  const cleanFragment = () => {
    if (window.location.hash && cleanHash(window.location.hash) !== window.location.hash) cleanAddressBar()
  }
  window.addEventListener('hashchange', cleanFragment)
  window.addEventListener('popstate', cleanFragment)

  if (dryRun) {
    console.info('[ga4 dry run] would load', GTAG_SRC)
    return
  }
  const script = document.createElement('script')
  script.async = true
  script.src = GTAG_SRC
  document.head.appendChild(script)
}

function sendPageView(): void {
  const page = currentPage()
  gtag!('set', page)
  gtag!('event', 'page_view', page)
  diagnostics!.pageViews.push(page)
}

/** The tag must not run on this page: turn it off and load the page again without it. */
function leaveForFullLoad(): void {
  leaving = true
  ;(window as unknown as Record<string, unknown>)[DISABLE_FLAG] = true
  diagnostics!.reloads += 1
  window.location.reload()
}

/** Call on the first render and on every route change, with the route's pathname. */
export function trackRoute(pathname: string): void {
  if (!mode) startAnalytics()
  const decision = pageViewDecision(lastPath, pathname)
  if (decision === 'same_page') return
  lastPath = normalisePath(pathname)
  routesSeen += 1
  if (mode === 'off' || leaving || !diagnostics) return

  // Decide on the address the page really has, not only the router's pathname.
  if (decision === 'untracked' || !isTrackedPath(window.location.pathname)) {
    if (diagnostics.tagLoaded) leaveForFullLoad()
    return
  }
  if (consentDenied()) {
    diagnostics.consent = 'denied'
    return
  }
  cleanAddressBar()
  loadTag()
  sendPageView()
}

/**
 * The visitor's analytics choice in this browser, for the control on /privacy. 'not_used' where
 * GA4 never runs (local, other hosts). 'off_by_browser' when Global Privacy Control or Do Not Track
 * is on: only the browser can change it.
 */
export type AnalyticsChoice = 'on' | 'off' | 'off_by_browser' | 'not_used'

export function getAnalyticsChoice(override?: string | null): AnalyticsChoice {
  startAnalytics({ override })
  if (mode === 'off') return 'not_used'
  if (isAnalyticsConsentDenied(browserSignals())) return 'off_by_browser'
  return storedChoice() === 'denied' ? 'off' : 'on'
}

/** Removes the GA4 cookies (_ga, _ga_<stream>) from this host and the parent domains they can be set on. */
function clearAnalyticsCookies(): void {
  const names = document.cookie
    .split(';')
    .map((c) => c.split('=')[0].trim())
    .filter((n) => n === '_ga' || n.startsWith('_ga_'))
  const parts = window.location.hostname.split('.')
  const domains = ['']
  for (let i = 0; i < parts.length - 1; i += 1) domains.push(`; domain=.${parts.slice(i).join('.')}`)
  for (const name of names) {
    for (const domain of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`
  }
}

/**
 * The visible opt-out. Off: stores 'denied' here and in the cookie shared with app.cloudrent.me,
 * stops the loaded tag, removes the GA4 cookies and reloads, so the page comes back with no tag.
 * On: clears both and reloads.
 */
export function setAnalyticsOptOut(off: boolean): void {
  if (off) {
    writeStorage(() => localStorage, CONSENT_STORAGE_KEY, 'denied')
    writeSharedOptOut(true)
    ;(window as unknown as Record<string, unknown>)[DISABLE_FLAG] = true
    clearAnalyticsCookies()
  } else {
    writeSharedOptOut(false)
    try {
      localStorage.removeItem(CONSENT_STORAGE_KEY)
    } catch {
      // Storage blocked: nothing was stored, so analytics was never off by choice.
    }
  }
  leaving = true
  window.location.reload()
}

/** The Switch link for this visitor: the campaign they arrived with, or the default. */
export function getSwitchCampaignUrl(defaultUrl: string): string {
  rememberCampaign()
  return switchCampaignUrl(defaultUrl, readStorage(() => sessionStorage, CAMPAIGN_UTM_STORAGE_KEY))
}
