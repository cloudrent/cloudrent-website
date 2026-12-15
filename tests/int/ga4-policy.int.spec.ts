import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  GA4_MEASUREMENT_ID,
  SAFE_QUERY_PARAMS,
  carriesAuthHandoff,
  cleanHash,
  cleanRelativeUrl,
  cleanSearch,
  isAnalyticsConsentDenied,
  isSafeParamValue,
} from '@/analytics/googleTagPolicy'
import {
  TRACKED_PATHS,
  UNTRACKED_PUBLIC_PATHS,
  campaignUtms,
  canonicalPath,
  isTrackedPath,
  originOnlyReferrer,
  pageViewDecision,
  switchCampaignUrl,
  SHARED_OPT_OUT_COOKIE,
  hasSharedOptOut,
  sharedOptOutCookie,
  sharedOptOutDomain,
  wwwAnalyticsMode,
  wwwCleanRelativeUrl,
  wwwPageLocation,
} from '@/analytics/wwwAnalyticsPolicy'
import {
  APPROVED_CAMPAIGN_VALUES,
  approvedCampaignSearch,
  isApprovedCampaignValue,
} from '@/analytics/approvedCampaignValues'
import { CAMPAIGN_URL } from '@/campaigns/dec2026Switch'

const ROOT = path.resolve(__dirname, '../..')
const UUID = '3f2b8c1e-9a4d-4e7f-8b2c-1d0e9f8a7b6c'
const at = (rel: string) => new URL(rel, 'https://www.cloudrent.me')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(tsx?|jsx?|mjs|cjs|html)$/.test(name) ? [full] : []
  })
}

describe('mirror of the app policy', () => {
  const appPolicy = path.join(
    process.env.CLOUDRENT_PRO_DIR ?? path.join(os.homedir(), 'cloudrent-pro'),
    'shared/analytics/googleTagPolicy.ts',
  )
  it.skipIf(!existsSync(appPolicy))('every mirrored line is in the app policy, in the same order', () => {
    const app = readFileSync(appPolicy, 'utf8').split('\n')
    const mirror = readFileSync(path.join(ROOT, 'src/analytics/googleTagPolicy.ts'), 'utf8').split('\n')
    const body = mirror.slice(mirror.indexOf('// ---- verbatim from the app below this line ----') + 1).filter((l) => l.trim() !== '')
    let from = 0
    for (const line of body) {
      const found = app.indexOf(line, from)
      expect(found, `not in the app policy (or out of order): ${line}`).toBeGreaterThanOrEqual(0)
      from = found + 1
    }
  })
})

describe('measurement id and scope', () => {
  it('is the approved GA4 stream only', () => {
    expect(GA4_MEASUREMENT_ID).toBe('G-YRDCN8VZB6')
  })

  it('no website source loads GTM, Google Ads, Clarity or another Google id', () => {
    const hits: string[] = []
    for (const file of sourceFiles(path.join(ROOT, 'src'))) {
      const text = readFileSync(file, 'utf8')
      for (const pattern of [/GTM-[A-Z0-9]{4,}/, /\bAW-\d{6,}/, /\bGT-[A-Z0-9]{5,}/, /G-(?!YRDCN8VZB6)[A-Z0-9]{8,}/, /clarity\.ms/, /gtm\.js/, /googleadservices|doubleclick/]) {
        if (pattern.test(text)) hits.push(`${path.relative(ROOT, file)} ${pattern}`)
      }
    }
    expect(hits).toEqual([])
  })

  it('only the (frontend) and (landing) layouts render GA4, and never in draft mode', () => {
    const layouts = sourceFiles(path.join(ROOT, 'src/app')).filter((f) => f.endsWith('layout.tsx'))
    const users = layouts.filter((f) => readFileSync(f, 'utf8').includes('<GoogleAnalytics'))
    expect(users.map((f) => path.relative(ROOT, f)).sort()).toEqual([
      'src/app/(frontend)/layout.tsx',
      'src/app/(landing)/layout.tsx',
    ])
    for (const f of users) expect(readFileSync(f, 'utf8')).toContain('{!isEnabled && <GoogleAnalytics />}')
  })

  it('the demo booking no longer puts the visitor email or company into a data layer', () => {
    const widget = readFileSync(path.join(ROOT, 'src/components/Booking/BookingWidget.tsx'), 'utf8')
    const pushes = widget.match(/dataLayer\.push\(\{[\s\S]*?\}\)/g) ?? []
    expect(pushes.length).toBeGreaterThan(0)
    for (const push of pushes) expect(push).not.toMatch(/user_email|formData/)
  })
})

describe('mode by host', () => {
  it('is live only on www.cloudrent.me', () => {
    expect(wwwAnalyticsMode('www.cloudrent.me')).toBe('live')
    expect(wwwAnalyticsMode('WWW.CloudRent.me')).toBe('live')
    expect(wwwAnalyticsMode('cloudrent.me')).toBe('off')
    expect(wwwAnalyticsMode('app.cloudrent.me')).toBe('off')
    expect(wwwAnalyticsMode('demo.cloudrent.me')).toBe('off')
  })
  it('is a dry run on this project’s Vercel deployments and off elsewhere', () => {
    expect(wwwAnalyticsMode('cloudrent-website-iwrwjteq6-cloud-rent.vercel.app')).toBe('dryrun')
    expect(wwwAnalyticsMode('cloudrent-website-git-feat-www-ga4-restore-cloud-rent.vercel.app')).toBe('dryrun')
    expect(wwwAnalyticsMode('other-project.vercel.app')).toBe('off')
    expect(wwwAnalyticsMode('localhost')).toBe('off')
  })
  it('takes the local override and ignores anything else', () => {
    expect(wwwAnalyticsMode('localhost', 'live')).toBe('live')
    expect(wwwAnalyticsMode('www.cloudrent.me', 'off')).toBe('off')
    expect(wwwAnalyticsMode('localhost', 'yes')).toBe('off')
  })
})

describe('consent (app cases)', () => {
  it('is denied by Global Privacy Control, Do Not Track or a stored choice', () => {
    expect(isAnalyticsConsentDenied({ globalPrivacyControl: true })).toBe(true)
    expect(isAnalyticsConsentDenied({ doNotTrack: '1' })).toBe(true)
    expect(isAnalyticsConsentDenied({ doNotTrack: 'yes' })).toBe(true)
    expect(isAnalyticsConsentDenied({ stored: 'denied' })).toBe(true)
  })
  it('is not denied without a signal', () => {
    expect(isAnalyticsConsentDenied({})).toBe(false)
    expect(isAnalyticsConsentDenied({ globalPrivacyControl: false, doNotTrack: '0', stored: 'granted' })).toBe(false)
    expect(isAnalyticsConsentDenied({ doNotTrack: 'unspecified', stored: null })).toBe(false)
  })
})

describe('route allowlist', () => {
  const sitemapPaths = [
    '/', '/about/', '/ai-check/', '/ai-damage-detection/', '/cloudrent-pro-vs-booqable/', '/cloudrent-pro-vs-hirepos/',
    '/cloudrent-pro-vs-point-of-rental/', '/cloudrent-pro-vs-texada/', '/compare/cloudrent-vs-erp/',
    '/compare/cloudrent-vs-spreadsheets/', '/construction-equipment-rental-software/', '/contact/', '/demo/',
    '/equipment-damage-protection/', '/equipment-rental-software-australia/', '/equipment-rental-software/',
    '/event-hire-software/', '/faq/', '/features/', '/glossary/', '/hire-business-software/', '/mobile-app/',
    '/plant-tool-hire-software/', '/posts/', '/pricing/', '/privacy/', '/rental-inventory-management-software/',
    '/roadmap/', '/safety-compliance/', '/scorecard/', '/temp-fence-hire-software/', '/terms/', '/toilet-hire-software/',
    '/training/', '/trial/', '/videos/', '/web-portal/',
  ]

  it('measures every public marketing page in the sitemap, with or without the trailing slash', () => {
    for (const p of sitemapPaths) {
      expect(isTrackedPath(p), p).toBe(true)
      expect(isTrackedPath(p.replace(/\/$/, '') || '/'), p).toBe(true)
    }
    expect(TRACKED_PATHS).toHaveLength(sitemapPaths.length)
  })

  it('the deliberately unmeasured public pages are never measured', () => {
    expect(UNTRACKED_PUBLIC_PATHS).toEqual(['/search', '/links', '/dollar-offer'])
    for (const p of UNTRACKED_PUBLIC_PATHS) expect(isTrackedPath(p), p).toBe(false)
  })

  it('measures blog posts and blog index pages', () => {
    expect(isTrackedPath('/posts/how-to-reduce-equipment-downtime/')).toBe(true)
    expect(isTrackedPath('/posts/rental-trends-2026-2027')).toBe(true)
    expect(isTrackedPath('/posts/page/2/')).toBe(true)
  })

  it('never measures the CMS admin, preview, API, search, embedded or other unlisted routes', () => {
    for (const p of [
      '/admin', '/admin/', '/admin/collections/users/1', '/admin/login',
      '/next/preview', '/next/preview/', '/next/exit-preview', '/next/seed',
      '/api/booking/slots', '/api/ai-visibility/result', '/api/cron/send-reminders',
      '/search', '/search/',
      '/embed/demo', '/embed/demo/', '/embed/training',
      '/links', '/dollar-offer', '/help', '/help/article/x',
      '/some-new-cms-page', '/pricing/extra', '/Pricing', '/POSTS/x', '/posts/page/0', '/posts/page/x',
      '/posts/Bad_Slug', '/posts/a--b', '/posts/x/y', `/posts/${'a'.repeat(160)}`, '/posts/jane@example.com',
    ]) {
      expect(isTrackedPath(p), p).toBe(false)
    }
  })
})

describe('page_location and page_referrer', () => {
  it('page_location is origin, canonical path and approved campaign parameters, never a fragment', () => {
    expect(wwwPageLocation(at('/pricing?utm_source=google&email=a%40b.com&q=jane&token=x#access_token=y'))).toBe(
      'https://www.cloudrent.me/pricing/?utm_source=google',
    )
    expect(wwwPageLocation(at('/?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch'))).toBe(
      'https://www.cloudrent.me/?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch',
    )
    expect(wwwPageLocation(at('/demo/#book'))).toBe('https://www.cloudrent.me/demo/')
    expect(canonicalPath('/pricing')).toBe('/pricing/')
    expect(canonicalPath('/')).toBe('/')
  })

  it('page_referrer is the origin only', () => {
    expect(originOnlyReferrer('https://news.example.com/story?id=123&email=a%40b.com#x')).toBe('https://news.example.com/')
    expect(originOnlyReferrer('https://app.cloudrent.me/rentals/' + UUID)).toBe('https://app.cloudrent.me/')
    expect(originOnlyReferrer('https://www.cloudrent.me/search/?q=jane+smith')).toBe('https://www.cloudrent.me/')
  })

  it('drops empty, invalid and non-web referrers', () => {
    expect(originOnlyReferrer('')).toBe('')
    expect(originOnlyReferrer('not a url')).toBe('')
    expect(originOnlyReferrer('android-app://com.google.android.gm/')).toBe('')
  })
})

describe('one page view per page visit', () => {
  it('sends for a new allowlisted page and skips repeats of the same page', () => {
    expect(pageViewDecision(null, '/')).toBe('send')
    expect(pageViewDecision('/', '/')).toBe('same_page')
    expect(pageViewDecision('/pricing', '/pricing/')).toBe('same_page')
    expect(pageViewDecision('/', '/pricing/')).toBe('send')
    expect(pageViewDecision('/pricing', '/')).toBe('send')
  })
  it('never sends for an unlisted page', () => {
    expect(pageViewDecision('/', '/search/')).toBe('untracked')
    expect(pageViewDecision(null, '/admin')).toBe('untracked')
  })
})

describe('app cases: query, fragment and value cleaning', () => {
  it('keeps UTM parameters in order and drops everything else, including click ids', () => {
    expect(
      cleanSearch('?utm_source=google&email=a%40b.com&utm_medium=cpc&token=x&gclid=G1&fbclid=F1&session_id=cs_live_1&canceled=true'),
    ).toBe('?utm_source=google&utm_medium=cpc')
    expect(SAFE_QUERY_PARAMS).toEqual(['utm_source', 'utm_medium', 'utm_campaign', 'utm_id'])
  })
  it('keeps only the first of a repeated parameter, and nothing when nothing is safe', () => {
    expect(cleanSearch('?utm_source=a&utm_source=b')).toBe('?utm_source=a')
    expect(cleanSearch('?session_id=cs_live_1&preview=open')).toBe('')
    expect(cleanSearch('')).toBe('')
  })
  it('keeps a plain anchor and drops a fragment that carries values', () => {
    expect(cleanHash('#offer-conditions')).toBe('#offer-conditions')
    expect(cleanHash('#access_token=abc&type=recovery')).toBe('')
    expect(cleanRelativeUrl(at('/pricing/?utm_source=a&token=b#plans'))).toBe('/pricing/?utm_source=a#plans')
    expect(cleanRelativeUrl(at('/demo/?email=a%40b.com#x=1'))).toBe('/demo/')
  })
  it('keeps ordinary campaign values', () => {
    for (const v of ['google', 'cpc', 'dec2026_switch', 'dec2026-switch', 'paid_social', 'v2.1']) {
      expect(isSafeParamValue(v), v).toBe(true)
    }
  })
  it('drops values that carry a person, free text or a credential', () => {
    for (const v of [
      'probe@example.com', 'a%40b.com', '0412345678', '+61 412 345 678', UUID, 'cs_live_a1B2c3D4e5F6g7H8',
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc', 'https://evil.example/x', 'x'.repeat(61), '', 'Jane Smith',
      'jane+smith', 'Google', '-leading-dash', 'jane.smith@example.com',
    ]) {
      expect(isSafeParamValue(v), v).toBe(false)
    }
  })
  it('never passes the free-text utm_term and utm_content', () => {
    expect(cleanSearch('?utm_source=google&utm_term=jane&utm_content=hero_a&utm_campaign=dec2026_switch')).toBe(
      '?utm_source=google&utm_campaign=dec2026_switch',
    )
  })
  it('finds sign-in handoffs and ignores campaign links', () => {
    expect(carriesAuthHandoff({ search: '?code=abc', hash: '' })).toBe(true)
    expect(carriesAuthHandoff({ search: '?utm_source=a&gclid=b', hash: '#demo' })).toBe(false)
  })
})

describe('Switch link keeps approved campaign UTMs', () => {
  it('stores only a campaign arrival, cut to approved parameters', () => {
    expect(campaignUtms('?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch&fbclid=F1&email=a%40b.com')).toBe(
      '?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch',
    )
    expect(campaignUtms('?utm_medium=cpc')).toBe('')
    expect(campaignUtms('?utm_source=Jane%20Smith')).toBe('')
    expect(campaignUtms('')).toBe('')
  })
  it('uses the campaign the visitor arrived with, or the fixed default', () => {
    expect(switchCampaignUrl(CAMPAIGN_URL, '?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch')).toBe(
      'https://app.cloudrent.me/switch?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch',
    )
    expect(switchCampaignUrl(CAMPAIGN_URL, null)).toBe(CAMPAIGN_URL)
    expect(switchCampaignUrl(CAMPAIGN_URL, '')).toBe(CAMPAIGN_URL)
  })
  it('ignores a stored value that was changed to carry anything else', () => {
    expect(switchCampaignUrl(CAMPAIGN_URL, '?utm_source=facebook&email=a%40b.com')).toBe(CAMPAIGN_URL)
    expect(switchCampaignUrl(CAMPAIGN_URL, '?utm_source=facebook#x')).toBe(CAMPAIGN_URL)
    expect(switchCampaignUrl(CAMPAIGN_URL, 'https://evil.example/?utm_source=a')).toBe(CAMPAIGN_URL)
  })
})

describe('exact campaign value allowlist (approved 15 Dec 2026)', () => {
  // Values the app's format rule lets through (tasks/www-ga4-restore.md, UTM values). None may reach GA4 from www.
  const PROBLEM_VALUES = [
    'jane.smith.gmail.com', 'janesmith', 'jane_smith', 'jsmith1975', 'a1b2c3d4e5f6g7h', 'deadbeefcafebabe',
    'abcdefghijklmnopqrstuvwxyz', 'cs_live_a1b2c3', '12-smith-st-brisbane', 'qld-4000',
  ]

  it('is exactly the approved list, with no utm_id', () => {
    expect(APPROVED_CAMPAIGN_VALUES).toEqual({
      utm_source: ['website', 'brevo', 'linkedin', 'facebook', 'instagram', 'google', 'youtube', 'chatgpt.com'],
      utm_medium: ['referral', 'email', 'social', 'organic', 'paid_social', 'cpc'],
      utm_campaign: ['dec2026_switch'],
    })
    expect(Object.isFrozen(APPROVED_CAMPAIGN_VALUES)).toBe(true)
    for (const values of Object.values(APPROVED_CAMPAIGN_VALUES)) expect(Object.isFrozen(values)).toBe(true)
  })

  it('the website default Switch link uses approved values only', () => {
    const search = new URL(CAMPAIGN_URL).search
    expect(approvedCampaignSearch(search)).toBe(search)
  })

  it('keeps every approved value, in order', () => {
    for (const [key, values] of Object.entries(APPROVED_CAMPAIGN_VALUES)) {
      for (const value of values) expect(approvedCampaignSearch(`?${key}=${value}`), `${key}=${value}`).toBe(`?${key}=${value}`)
    }
    expect(approvedCampaignSearch('?utm_campaign=dec2026_switch&utm_source=chatgpt.com&utm_medium=referral')).toBe(
      '?utm_campaign=dec2026_switch&utm_source=chatgpt.com&utm_medium=referral',
    )
  })

  it('drops the problem values the format rule passes, from every parameter and every output', () => {
    for (const value of PROBLEM_VALUES) {
      for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
        expect(isSafeParamValue(value), value).toBe(true) // the shared rule alone would have sent it
        expect(isApprovedCampaignValue(key, value), `${key}=${value}`).toBe(false)
        const search = `?${key}=${encodeURIComponent(value)}`
        expect(approvedCampaignSearch(search)).toBe('')
        expect(wwwPageLocation(at(`/pricing${search}`))).toBe('https://www.cloudrent.me/pricing/')
        expect(wwwCleanRelativeUrl(at(`/pricing/${search}#plans`))).toBe('/pricing/#plans')
        expect(campaignUtms(search)).toBe('')
        expect(switchCampaignUrl(CAMPAIGN_URL, search)).toBe(CAMPAIGN_URL)
      }
    }
  })

  it('drops an unknown value and keeps the approved ones beside it', () => {
    expect(wwwPageLocation(at('/?utm_source=facebook&utm_medium=janesmith&utm_campaign=dec2026_switch'))).toBe(
      'https://www.cloudrent.me/?utm_source=facebook&utm_campaign=dec2026_switch',
    )
    expect(campaignUtms('?utm_source=jsmith1975&utm_medium=email&utm_campaign=dec2026_switch')).toBe('')
  })

  it('is exact: no other case, spacing, prefix, suffix or encoding trick', () => {
    for (const value of ['Facebook', 'FACEBOOK', ' facebook', 'facebook ', 'facebook.', 'facebook-jane', 'chatgpt', 'www.chatgpt.com', 'chatgpt.com/jane', 'dec2026-switch', 'dec2026_switch_jane']) {
      expect(isApprovedCampaignValue('utm_source', value) || isApprovedCampaignValue('utm_campaign', value), value).toBe(false)
    }
    expect(approvedCampaignSearch('?utm_source=%66acebook')).toBe('?utm_source=facebook') // decodes to the approved value
    expect(approvedCampaignSearch('?utm_source=face%20book')).toBe('')
  })

  it('drops utm_id, utm_term, utm_content and approved values under another parameter', () => {
    expect(approvedCampaignSearch('?utm_id=dec2026_switch&utm_term=google&utm_content=facebook&utm_medium=facebook&ref=google')).toBe('')
    expect(isApprovedCampaignValue('toString', 'website')).toBe(false)
    expect(isApprovedCampaignValue('__proto__', 'website')).toBe(false)
  })

  it('keeps the first approved value of a repeated parameter', () => {
    expect(approvedCampaignSearch('?utm_source=janesmith&utm_source=google&utm_source=facebook')).toBe('?utm_source=google')
  })
})

describe('opt-out shared with app.cloudrent.me', () => {
  it('is a cookie on cloudrent.me for every cloudrent.me host, host-only elsewhere', () => {
    expect(sharedOptOutDomain('www.cloudrent.me')).toBe('cloudrent.me')
    expect(sharedOptOutDomain('app.cloudrent.me')).toBe('cloudrent.me')
    expect(sharedOptOutDomain('WWW.CloudRent.me')).toBe('cloudrent.me')
    expect(sharedOptOutDomain('cloudrent-website-abc-cloud-rent.vercel.app')).toBeNull()
    expect(sharedOptOutDomain('notcloudrent.me')).toBeNull()
    expect(sharedOptOutDomain('cloudrent.me.evil.example')).toBeNull()
  })
  it('sets "1" for 400 days and removes with Max-Age=0; carries no identifier', () => {
    expect(SHARED_OPT_OUT_COOKIE).toBe('cr_analytics_optout')
    expect(sharedOptOutCookie({ hostname: 'www.cloudrent.me', protocol: 'https:' }, true)).toBe(
      'cr_analytics_optout=1; Path=/; Domain=cloudrent.me; Max-Age=34560000; SameSite=Lax; Secure',
    )
    expect(sharedOptOutCookie({ hostname: 'www.cloudrent.me', protocol: 'https:' }, false)).toBe(
      'cr_analytics_optout=; Path=/; Domain=cloudrent.me; Max-Age=0; SameSite=Lax; Secure',
    )
    expect(sharedOptOutCookie({ hostname: 'localhost', protocol: 'http:' }, true)).toBe(
      'cr_analytics_optout=1; Path=/; Max-Age=34560000; SameSite=Lax',
    )
  })
  it('reads only the exact opt-out value', () => {
    expect(hasSharedOptOut('_ga=GA1.2.1.2; cr_analytics_optout=1')).toBe(true)
    expect(hasSharedOptOut('cr_analytics_optout=1')).toBe(true)
    expect(hasSharedOptOut('cr_analytics_optout=')).toBe(false)
    expect(hasSharedOptOut('cr_analytics_optout=0; x=cr_analytics_optout=1x')).toBe(false)
    expect(hasSharedOptOut('')).toBe(false)
  })
})
