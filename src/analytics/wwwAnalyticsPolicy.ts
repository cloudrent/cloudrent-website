/**
 * Where GA4 may run on the marketing website, what it may see, and which Switch link a visitor gets.
 * DOM-free, so every rule here is unit tested (tests/int/ga4-policy.int.spec.ts). The rules shared
 * with the app (consent, campaign parameter values, URL cleaning) come from googleTagPolicy.ts, the
 * verbatim mirror of cloudrent-pro shared/analytics/googleTagPolicy.ts.
 *
 * - Live only on www.cloudrent.me. Vercel previews of this project run a dry run: calls are recorded
 *   in the page, nothing loads or sends. Everywhere else (localhost, other hosts) it is off.
 * - Only routes on the allowlist below are measured. An unknown route, a new CMS page, search, the
 *   CMS admin, preview, API and embedded routes are never measured.
 * - page_location: origin, path and approved campaign values only (approvedCampaignValues.ts, exact
 *   match). Never a fragment.
 * - page_referrer: the referring site's origin only.
 *
 * No Google Ads, GTM or Clarity. Approved 15 December 2026 (tasks/www-ga4-restore.md).
 */
import { approvedCampaignSearch } from './approvedCampaignValues'
import { cleanHash, normalisePath, type AnalyticsMode } from './googleTagPolicy'

/** The only host that sends to Google. */
export const WWW_LIVE_HOST = 'www.cloudrent.me'

/**
 * Vercel deployments of this project (cloudrent-website-<id>-cloud-rent.vercel.app and the
 * cloudrent-website-git-<branch> aliases). They run a dry run, so a preview never reports to the
 * production property.
 */
const PREVIEW_HOST = /^cloudrent-website-[a-z0-9-]+\.vercel\.app$/

/**
 * live on www, dryrun on previews, off everywhere else. `override` is NEXT_PUBLIC_GA4_MODE, which
 * the component passes only outside a production build, so a deployed build is always decided by host.
 */
export function wwwAnalyticsMode(hostname: string, override?: string | null): AnalyticsMode {
  if (override === 'live' || override === 'dryrun' || override === 'off') return override
  const host = hostname.toLowerCase()
  if (host === WWW_LIVE_HOST) return 'live'
  if (PREVIEW_HOST.test(host)) return 'dryrun'
  return 'off'
}

/**
 * Public marketing pages that may be measured, as normalisePath gives them. Exact paths. A page not
 * listed here is not measured until it is added. Left out on purpose: /search (free text in the
 * URL), /links, /dollar-offer and /help (never measured before), and CMS pages served by /[slug].
 */
export const TRACKED_PATHS: readonly string[] = Object.freeze([
  '/',
  '/about',
  '/ai-check',
  '/ai-damage-detection',
  '/cloudrent-pro-vs-booqable',
  '/cloudrent-pro-vs-hirepos',
  '/cloudrent-pro-vs-point-of-rental',
  '/cloudrent-pro-vs-texada',
  '/compare/cloudrent-vs-erp',
  '/compare/cloudrent-vs-spreadsheets',
  '/construction-equipment-rental-software',
  '/contact',
  '/demo',
  '/equipment-damage-protection',
  '/equipment-rental-software',
  '/equipment-rental-software-australia',
  '/event-hire-software',
  '/faq',
  '/features',
  '/glossary',
  '/hire-business-software',
  '/mobile-app',
  '/plant-tool-hire-software',
  '/posts',
  '/pricing',
  '/privacy',
  '/rental-inventory-management-software',
  '/roadmap',
  '/safety-compliance',
  '/scorecard',
  '/temp-fence-hire-software',
  '/terms',
  '/toilet-hire-software',
  '/training',
  '/trial',
  '/videos',
  '/web-portal',
])

/**
 * Public pages in the sitemap that are deliberately not measured. The sitemap check
 * (tests/ga4/sitemap.ga4.spec.ts) fails for any sitemap page that is neither measured nor listed here.
 */
export const UNTRACKED_PUBLIC_PATHS: readonly string[] = Object.freeze([
  '/search', // free text in the URL
  '/links', // never measured before; link-in-bio page
  '/dollar-offer', // never measured before; standalone layout
])

/** A blog post: lower case words joined by single hyphens, as the CMS writes post slugs. */
const POST_PATH = /^\/posts\/[a-z0-9]+(?:-[a-z0-9]+)*$/
const POST_PATH_MAX = 160
/** A page of the blog index. */
const POST_INDEX_PAGE = /^\/posts\/page\/[1-9][0-9]{0,2}$/

/**
 * True when a page may be measured. The path must already be lower case: routes on this site are
 * case-sensitive, so /Pricing is not the pricing page.
 */
export function isTrackedPath(pathname: string): boolean {
  if (pathname !== pathname.toLowerCase()) return false
  const path = normalisePath(pathname)
  if (TRACKED_PATHS.includes(path)) return true
  if (POST_INDEX_PAGE.test(path)) return true
  return path.length <= POST_PATH_MAX && POST_PATH.test(path)
}

/** The path as the site serves it (trailingSlash: true), so reports keep the paths they had under GTM. */
export function canonicalPath(pathname: string): string {
  const path = normalisePath(pathname)
  return path === '/' ? '/' : `${path}/`
}

/** page_location for GA4: origin, canonical path, approved campaign values. Never a fragment. */
export function wwwPageLocation(url: { origin: string; pathname: string; search: string }): string {
  return `${url.origin}${canonicalPath(url.pathname)}${approvedCampaignSearch(url.search)}`
}

/**
 * What a measured page may show in its address bar before the tag loads: same path, approved
 * campaign values, a plain anchor. Stricter than the app's cleanRelativeUrl, whose value rule is a
 * format check: here an unknown value never stays where the tag could read it.
 */
export function wwwCleanRelativeUrl(url: { pathname: string; search: string; hash: string }): string {
  return `${url.pathname}${approvedCampaignSearch(url.search)}${cleanHash(url.hash)}`
}

/** The referrer GA4 may report: the referring site's origin only, or '' when there is none. */
export function originOnlyReferrer(referrer: string): string {
  if (!referrer) return ''
  let url: URL
  try {
    url = new URL(referrer)
  } catch {
    return ''
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
  return `${url.origin}/`
}

/** Why a route change did or did not send a page view. */
export type PageViewDecision = 'send' | 'same_page' | 'untracked'

/**
 * One page view per page visit. A route change to the same path (a React re-run of the effect, a
 * query or fragment change) is the same visit. Returning to a page after another one is a new visit.
 */
export function pageViewDecision(previousPath: string | null, pathname: string): PageViewDecision {
  if (previousPath !== null && normalisePath(previousPath) === normalisePath(pathname)) return 'same_page'
  return isTrackedPath(pathname) ? 'send' : 'untracked'
}

/** Session key for the approved campaign parameters the visitor arrived with. */
export const CAMPAIGN_UTM_STORAGE_KEY = 'cr-campaign-utms'

/**
 * The approved campaign values in a URL's query, ready to store, or '' when it carries none.
 * Only a set with an approved utm_source counts as a campaign arrival.
 */
export function campaignUtms(search: string): string {
  const clean = approvedCampaignSearch(search)
  return new URLSearchParams(clean).has('utm_source') ? clean : ''
}

/**
 * The Switch link for this visitor. When they arrived from a campaign, its approved parameters
 * replace the website's own, so /switch credits the campaign. Otherwise the fixed default link.
 * A stored value is checked again, so a value changed in storage cannot add anything to the link.
 */
export function switchCampaignUrl(defaultUrl: string, stored: string | null): string {
  if (!stored || campaignUtms(stored) !== stored) return defaultUrl
  const url = new URL(defaultUrl)
  return `${url.origin}${url.pathname}${stored}`
}

/**
 * The analytics opt-out shared by www.cloudrent.me and the app's public pages on app.cloudrent.me.
 * Each site also keeps its own localStorage choice, but localStorage is per host, so only a cookie on
 * the parent domain carries the choice across. It holds no identifier, only "1". The app reads the
 * same cookie (tasks/www-ga4-restore/app-analytics-hotfix.md, app hotfix).
 */
export const SHARED_OPT_OUT_COOKIE = 'cr_analytics_optout'
/** 400 days, the longest a browser keeps a cookie. Renewed on every visit while the choice stands. */
export const SHARED_OPT_OUT_MAX_AGE = 400 * 24 * 60 * 60

/** cloudrent.me on any cloudrent.me host, so the choice reaches every subdomain; null elsewhere (host-only cookie). */
export function sharedOptOutDomain(hostname: string): string | null {
  const host = hostname.toLowerCase()
  return host === 'cloudrent.me' || host.endsWith('.cloudrent.me') ? 'cloudrent.me' : null
}

/** The document.cookie string that sets (off = true) or removes the shared opt-out. */
export function sharedOptOutCookie(location: { hostname: string; protocol: string }, off: boolean): string {
  const domain = sharedOptOutDomain(location.hostname)
  return [
    `${SHARED_OPT_OUT_COOKIE}=${off ? '1' : ''}`,
    'Path=/',
    domain ? `Domain=${domain}` : '',
    off ? `Max-Age=${SHARED_OPT_OUT_MAX_AGE}` : 'Max-Age=0',
    'SameSite=Lax',
    location.protocol === 'https:' ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ')
}

/** True when document.cookie carries the shared opt-out. */
export function hasSharedOptOut(cookieHeader: string): boolean {
  return cookieHeader.split(';').some((part) => part.trim() === `${SHARED_OPT_OUT_COOKIE}=1`)
}
