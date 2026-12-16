/**
 * Mirror of cloudrent-pro shared/analytics/googleTagPolicy.ts at hotfix/analytics-allowlist (the app's
 * GA4 privacy policy). Only the parts the website shares with the app are copied, and every line below
 * is copied verbatim so the two can be compared with diff (tests/int/ga4-policy.int.spec.ts). Keep the
 * two in step: change the app first, then copy the change here. Website-only rules live in
 * wwwAnalyticsPolicy.ts. approvedCampaignValues.ts is a whole-file copy of the app's.
 *
 * Not copied: the app's host, path and title rules, the navigation guard and lead_submit.
 */
import { isApprovedCampaignValue } from './approvedCampaignValues'

// ---- verbatim from the app below this line ----

/** GA4 web stream of the marketing property 524752666. */
export const GA4_MEASUREMENT_ID = 'G-YRDCN8VZB6';

/**
 * Campaign parameters a tagged page may keep in its URL and report to Google, when their values
 * are on the approved list (approvedCampaignValues.ts) and pass isSafeParamValue. utm_term and
 * utm_content are left out: they are free text, the fields a mail merge or a hand-built link fills
 * with a name or an address. utm_id is left out until a value is approved. The CRM still records
 * all five from the launch URL (getFirstPartySearch), so first-party attribution loses nothing.
 */
export const SAFE_QUERY_PARAMS: readonly string[] = Object.freeze([
  'utm_source',
  'utm_medium',
  'utm_campaign',
]);

/**
 * Parameters that hand a credential to the page: Supabase sign-in, recovery and OAuth returns.
 * A document that opens with any of them is never tagged, and its URL is left alone so the
 * sign-in still completes.
 */
export const AUTH_HANDOFF_PARAMS: readonly string[] = Object.freeze([
  'code',
  'access_token',
  'refresh_token',
  'provider_token',
  'token',
  'token_hash',
  'type',
  'error',
  'error_code',
  'error_description',
]);

export type AnalyticsMode = 'live' | 'dryrun' | 'off';

/** Key for a visitor's stored analytics choice. 'denied' turns GA4 off in this browser. */
export const CONSENT_STORAGE_KEY = 'cr-analytics-consent';

/**
 * True when the visitor has said no to analytics: Global Privacy Control, Do Not Track, or a
 * stored 'denied' (storedChoicePlan). Then GA4 never loads: no script, no cookies, no cookieless pings.
 */
export function isAnalyticsConsentDenied(signals: {
  globalPrivacyControl?: unknown;
  doNotTrack?: unknown;
  stored?: string | null;
}): boolean {
  if (signals.globalPrivacyControl === true) return true;
  if (signals.doNotTrack === '1' || signals.doNotTrack === 'yes') return true;
  return signals.stored === 'denied';
}

/**
 * The analytics choice shared by app.cloudrent.me and www.cloudrent.me. localStorage is per host,
 * so only a cookie on the parent domain carries a choice from one site to the other. It holds no
 * identifier: "1" when the visitor turned analytics off, "0" when they turned it back on.
 */
export const SHARED_CONSENT_COOKIE = 'cr_analytics_optout';

/** 400 days, the longest a browser keeps a cookie. An "off" choice is renewed on every visit. */
export const SHARED_CONSENT_MAX_AGE = 400 * 24 * 60 * 60;

/** The shared choice: 'off', 'on' (turned back on), or null when none was made. */
export type SharedConsent = 'off' | 'on' | null;

/**
 * The production sites that share the choice. Only they write it for the whole cloudrent.me domain;
 * anywhere else (dev, tenant sites, previews, local) the cookie is host-only, so a test opt-out on dev
 * never changes production. Every cloudrent.me host can still read a production choice.
 */
export const SHARED_CONSENT_HOSTS: readonly string[] = Object.freeze(['cloudrent.me', 'www.cloudrent.me', 'app.cloudrent.me']);

/** cloudrent.me on the production sites, so the choice reaches both; null elsewhere (host-only cookie). */
export function sharedConsentDomain(hostname: string): string | null {
  return SHARED_CONSENT_HOSTS.includes(hostname.toLowerCase()) ? 'cloudrent.me' : null;
}

/** The document.cookie string that records the shared choice. */
export function sharedConsentCookie(location: { hostname: string; protocol: string }, choice: 'off' | 'on'): string {
  const domain = sharedConsentDomain(location.hostname);
  return [
    `${SHARED_CONSENT_COOKIE}=${choice === 'off' ? '1' : '0'}`,
    'Path=/',
    domain ? `Domain=${domain}` : '',
    `Max-Age=${SHARED_CONSENT_MAX_AGE}`,
    'SameSite=Lax',
    location.protocol === 'https:' ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ');
}

/** The shared choice in a document.cookie string. Any other value counts as no choice. */
export function readSharedConsent(cookieHeader: string): SharedConsent {
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed === `${SHARED_CONSENT_COOKIE}=1`) return 'off';
    if (trimmed === `${SHARED_CONSENT_COOKIE}=0`) return 'on';
  }
  return null;
}

/** What a site does with its two records of the visitor's choice when a page starts. */
export interface StoredChoicePlan {
  /** For isAnalyticsConsentDenied. */
  stored: 'denied' | null;
  /** Write the shared cookie as "off": carries a choice made only in this site's localStorage, and renews it. */
  renewSharedOff: boolean;
  /** Record 'denied' in localStorage too, so the choice survives a cleared or expired cookie. */
  writeLocalDenied: boolean;
  /** The visitor turned analytics back on on the other site: drop this site's old 'denied'. */
  clearLocalDenied: boolean;
}

/**
 * Reconciles the shared cookie with this site's localStorage choice. The cookie is the latest choice
 * from either site and wins. Without a cookie, a 'denied' kept in localStorage (an opt-out made
 * before the cookie existed, or a cookie that expired or was cleared) still counts and is copied to
 * the cookie. Nothing here can turn analytics on against Global Privacy Control or Do Not Track:
 * isAnalyticsConsentDenied checks those first.
 */
export function storedChoicePlan(shared: SharedConsent, local: string | null): StoredChoicePlan {
  const localDenied = local === 'denied';
  if (shared === 'off') return { stored: 'denied', renewSharedOff: true, writeLocalDenied: !localDenied, clearLocalDenied: false };
  if (shared === 'on') return { stored: null, renewSharedOff: false, writeLocalDenied: false, clearLocalDenied: localDenied };
  if (localDenied) return { stored: 'denied', renewSharedOff: true, writeLocalDenied: false, clearLocalDenied: false };
  return { stored: null, renewSharedOff: false, writeLocalDenied: false, clearLocalDenied: false };
}

/** Lower case, no trailing slash. React Router matches paths case-insensitively, so this does too. */
export function normalisePath(pathname: string): string {
  const lower = pathname.toLowerCase();
  const trimmed = lower.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/**
 * True when a value looks like it identifies a person or a record: eight or more digits in
 * total (phone, account and record numbers), a UUID, or a run of 16 or more letters and
 * digits mixed (tokens, hashes, session ids).
 */
function looksLikeIdentifier(value: string): boolean {
  if ((value.match(/\d/g) ?? []).length >= 8) return true;
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(value)) return true;
  return (value.match(/[A-Za-z0-9]{16,}/g) ?? []).some((run) => /\d/.test(run) && /[A-Za-z]/.test(run));
}

/**
 * Whether an approved parameter's value may reach Google. The name alone is not enough: a link can
 * put an address, a phone number or a token into any parameter. Only a campaign slug passes: lower
 * case letters and digits with . _ -, starting with a letter or digit, up to 60 characters, and not
 * shaped like an identifier. So no @, no spaces, no capitals, no slashes, no long numbers, no tokens.
 * A slug cannot carry an email address, a phone number or a written name ("Jane Smith"). It cannot
 * tell that "janesmith" is a person: campaign links are written by CloudRent, and the link
 * convention (tasks/fix-analytics-privacy.md 12.5) keeps people out of them.
 */
export function isSafeParamValue(value: string): boolean {
  if (!/^[a-z0-9][a-z0-9._-]{0,59}$/.test(value)) return false;
  return !looksLikeIdentifier(value);
}

/** The search string with only approved parameters and approved values, first of each, in order. '' when none remain. */
export function cleanSearch(search: string): string {
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const [key, value] of params) {
    if (SAFE_QUERY_PARAMS.includes(key) && !kept.has(key) && isApprovedCampaignValue(key, value) && isSafeParamValue(value)) {
      kept.append(key, value);
    }
  }
  const out = kept.toString();
  return out ? `?${out}` : '';
}

/** A plain in-page anchor (#offer-conditions) may stay in the address bar. Anything that could carry a value is dropped. */
export function cleanHash(hash: string): string {
  return /^#[A-Za-z0-9_-]{1,64}$/.test(hash) ? hash : '';
}

/** True when the URL opens with a sign-in, recovery or OAuth handoff in its query or fragment. */
export function carriesAuthHandoff(url: { search: string; hash: string }): boolean {
  const query = new URLSearchParams(url.search);
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''));
  return AUTH_HANDOFF_PARAMS.some((key) => query.has(key) || fragment.has(key));
}

/** What a tagged document may show in its address bar: same path, approved parameters, plain anchor. */
export function cleanRelativeUrl(url: { pathname: string; search: string; hash: string }): string {
  return `${url.pathname}${cleanSearch(url.search)}${cleanHash(url.hash)}`;
}
