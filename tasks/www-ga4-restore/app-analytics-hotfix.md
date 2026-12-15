# App analytics hotfix: exact UTM allowlist, shared opt-out, privacy notice

Status (15 Dec 2026, later): implemented on cloudrent-pro `hotfix/analytics-allowlist` (8b9fd9df), with one change
from this brief: turning analytics back on writes "0" rather than deleting the cookie, so an old local opt-out on the
other site cannot bring it back. See cloudrent-pro tasks/hotfix-analytics-allowlist.md. The text below is the original brief.

Status: prepared for a separate, controlled app hotfix. Nothing in the app has changed. Proposed branch
`hotfix/analytics-allowlist` (Ron runs `wt new hotfix-analytics-allowlist`, or approves CC creating it under the hotfix
lane). The app is under the V1 freeze: this is privacy remediation, so it fits the hotfix lane; record it in the
exception log if Ron prefers. reCAPTCHA and the legacy conversion events stay unchanged.

Reviewed read-only at cloudrent-pro f471e5a8.

## Order of deployment (important)
The website (feat/www-ga4-restore) writes the shared opt-out cookie and its privacy policy says an opt-out on the website
also covers the app's Switch pages. Today the app reads only its own localStorage, so that is not yet true.
Deploy this app hotfix to production **before, or together with**, the website. If the website ships first, an opt-out
made on www is not honoured on app.cloudrent.me/switch until the hotfix is live.

## 1. Shared opt-out (both directions)
Today (`client/src/lib/googleTag.ts`):
- `:105` consent reads `localStorage['cr-analytics-consent']` only; `:279` `getAnalyticsChoice` the same.
- `:301` `setAnalyticsOptOut` writes localStorage only. localStorage is per host, so www and app never see each other's
  choice. Global Privacy Control and Do Not Track already apply on both (browser signals).

Change:
- Add to `shared/analytics/googleTagPolicy.ts` (and mirror to the website): `SHARED_OPT_OUT_COOKIE = 'cr_analytics_optout'`,
  `sharedOptOutDomain`, `sharedOptOutCookie`, `hasSharedOptOut`, as in the website's `src/analytics/wwwAnalyticsPolicy.ts`
  (cookie `cr_analytics_optout=1; Path=/; Domain=cloudrent.me; Max-Age=34560000; SameSite=Lax; Secure`, value "1" only).
- Consent and `getAnalyticsChoice`: denied when the cookie is present or localStorage says denied.
- `setAnalyticsOptOut(true)`: also write the cookie; `(false)`: also remove it.
- On a tagged page with a standing opt-out, rewrite the cookie (renews the 400-day lifetime).
- Tenant hosts (`*.cloudrent.me`) will receive this cookie in requests; it holds no identifier and nothing reads it there.

Tests: consent denied by the cookie alone; opt-out writes it on `.cloudrent.me`; opt-in removes it; a browser test that
opts out on www (harness) then opens /switch and sees no tag and no collection request.

## 2. Exact UTM value allowlist
The Switch tag uses the format rule `isSafeParamValue`, which passes values such as `jane.smith.gmail.com`, `janesmith`,
`jsmith1975`, `a1b2c3d4e5f6g7h`, `cs_live_a1b2c3` and `12-smith-st-brisbane`.

Where campaign values reach Google: `shared/analytics/googleTagPolicy.ts:141` `cleanSearch`, used by `:164`
`cleanRelativeUrl` (address bar, `client/src/lib/googleTag.ts:181`, `:211`, history patch `googleTagPolicy.ts:266`),
`:173` `isCleanTaggedUrl` and `:178` `pageLocation`. Not sent to Google: `getFirstPartySearch` (`googleTag.ts:342`), the
CRM's first-touch attribution; leave it unchanged.

Change:
- Add `shared/analytics/approvedCampaignValues.ts` with the approved list (same as the website):
  utm_source website, brevo, linkedin, facebook, instagram, google, youtube, chatgpt.com;
  utm_medium referral, email, social, organic, paid_social, cpc; utm_campaign dec2026_switch; no utm_id.
- `cleanSearch` keeps a parameter only when its exact value is listed; keep `isSafeParamValue` as a second check.
  Remove `utm_id` from `SAFE_QUERY_PARAMS`.
- Tests in `shared/__tests__/googleTagPolicy.test.ts`: the same problem values as the website
  (`tests/int/ga4-policy.int.spec.ts`, "exact campaign value allowlist"), exactness, utm_id dropped, the website default
  Switch link kept.
- One source of truth: the website mirrors `approvedCampaignValues.ts` and the opt-out helpers verbatim; its parity test
  checks them. The website mirror parity test will fail when the app's `cleanSearch` changes, so update the website
  mirror in the same window.

## 3. App privacy notice
The Switch pages link to https://www.cloudrent.me/privacy/ (`SwitchCampaignPage.tsx:206`, `SwitchPromotionalTermsPage.tsx:73`),
which now covers the shared cookies, the app's Switch pages, the enquiry count and the shared opt-out.
`client/src/components/campaigns/AnalyticsChoice.tsx` notice, proposed wording:
- on (`:32`): "This page uses Google Analytics to count visits and enquiries, with cookies shared with www.cloudrent.me.
  No advertising cookies, and nothing you type is sent. [Privacy Policy](https://www.cloudrent.me/privacy/#analytics)"
- off: add "This choice also applies on www.cloudrent.me."
- off_by_browser: unchanged.

## Effects to check
- Links with values not on the list still open /switch; GA4 receives them without those values, so a visit without an
  approved source is attributed by its referrer. A new campaign, source or medium needs a list change in both places first.
- No change to consent defaults, tagged paths, the lead_submit event, reCAPTCHA or CRM attribution.

## Separate open item: reCAPTCHA
See tasks/www-ga4-restore.md, "Separate privacy review item: reCAPTCHA". Not part of this hotfix.
