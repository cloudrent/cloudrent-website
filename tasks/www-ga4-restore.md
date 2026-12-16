# www-ga4-restore: privacy-safe GA4 on www.cloudrent.me

Branch `feat/www-ga4-restore`, worktree `~/worktrees-website/www-ga4-restore`, from `origin/main` 916b26c.
Approved by Ron on 2026-12-15 (Option A, 12 requirements). Nothing goes to production without Ron's approval.

## Cause (investigation, 2026-12-15)
- www loaded GA4 only through GTM-T74BM7NG (`src/components/GoogleTagManager`).
- GTM version 17 (containment C2, 12-13 Dec) paused all 13 tags, including the G-YRDCN8VZB6 Google tag.
- Live capture showed gtm.js loading and no GA4 hits. The Vercel deploys of 12 and 14 Dec did not touch analytics.

## Plan
- [x] Remove GTM: delete `src/components/GoogleTagManager`, its use in `(frontend)` and `(landing)` layouts, `NEXT_PUBLIC_GTM_ID` in `.env.example`.
- [x] `src/analytics/googleTagPolicy.ts`: verbatim mirror of the shared parts of cloudrent-pro `shared/analytics/googleTagPolicy.ts` (consent, safe UTM values, query and fragment cleaning).
- [x] `src/analytics/wwwAnalyticsPolicy.ts`: host modes (live on www only, dry run on Vercel previews, off elsewhere), explicit route allowlist, page_location, origin-only referrer, one page view per path change, Switch link UTMs.
- [x] `src/analytics/googleAnalytics.ts`: browser runtime. gtag.js for G-YRDCN8VZB6 on its own data layer (`crDataLayer`), so the old `window.dataLayer` pushes reach nothing. Consent defaults deny all advertising storage; Google signals and ad personalisation off; no automatic page views; full page load when a tagged document reaches an untracked route.
- [x] `src/components/GoogleAnalytics`: client component in the `(frontend)` and `(landing)` layouts only, not rendered in draft mode.
- [x] `src/components/AnalyticsChoice` on /privacy: visible opt-out.
- [x] Switch CTAs carry approved inbound UTMs (`SwitchCampaignLink`, `useSwitchCampaignUrl`), falling back to the fixed `CAMPAIGN_URL`.
- [x] `BookingWidget`: stop putting the visitor's email and company into the legacy data layer push.
- [x] Tests: unit (policy), browser network harness (real gtag.js, collection endpoints blocked), preview integration (Ron runs, Vercel bypass secret).
- [x] tsc against main (0 before, 0 after), push.
- [x] Exact UTM value allowlist (Ron, 15 Dec 2026): `src/analytics/approvedCampaignValues.ts`, used for page_location, the address bar and the Switch link. utm_id omitted.
- [x] Privacy policy: browser and device information, IP address, the two analytics cookies, removal on opt-out; 2.2 cookies line points to Analytics choices; Last updated December 2026.
- [x] App recommendation (separate, app unchanged): tasks/www-ga4-restore/app-analytics-hotfix.md.
- [ ] Vercel preview built and reviewed (Ron).
- [x] Shared opt-out cookie `cr_analytics_optout` on .cloudrent.me (website side); shared cookie disclosure for www and the app's Switch pages.
- [x] App hotfix brief (UTM allowlist, shared opt-out, app notice): tasks/www-ga4-restore/app-analytics-hotfix.md.
- [x] Post-deploy check: tests/ga4/production.ga4.spec.ts (19 tests, all collection blocked).
- [ ] Preview integration test run with the bypass secret (Ron): 20 tests.
- [x] App hotfix prepared: cloudrent-pro `hotfix/analytics-allowlist` 8b9fd9df (V1 freeze exception approved by Ron).
- [x] Website uses the app's shared choice rules (mirror) and approved list (whole-file copy); cross-site browser tests.
- [ ] App hotfix deployed and verified (Ron; tests/ga4/app-production.ga4.spec.ts).
- [ ] Production deploy (Ron's approval).

## Results (2026-12-15)
- `npx tsc --noEmit 2>&1 | grep -c "error TS"`: 0 on 916b26c, 0 on this branch (tests included).
- Unit: `vitest run tests/int/ga4-policy.int.spec.ts tests/int/dec2026-switch.int.spec.ts`: 41 passed (after the allowlist). The mirror check ran against cloudrent-pro f471e5a8.
- Browser network test: `playwright test --config=playwright.ga4.config.ts`: 23 runtime and 1 sitemap passed (after the allowlist), 20 preview tests skipped (need PREVIEW_URL and the bypass secret). Output: tasks/www-ga4-restore/runtime-network-test.txt.

## Findings for Ron
- gtag.js sends each GA4 hit to www.google-analytics.com/g/collect (or region1 variants) and a copy to www.google.com/g/collect. One early test run blocked only google-analytics.com; see "Test page views to exclude" below. Every later run blocks all of them.
- Verified in the network audit: the app's /switch tag also sends each hit to www.google.com/g/collect.
- Legacy dataLayer pushes (contact submit, demo booking, popups, video, scorecard, AI check) are now inert: those GA4 events were GTM-only and are not recorded until approved again.
- Vercel env var NEXT_PUBLIC_GTM_ID, if set, is now unused and can be removed.
- The privacy policy text names Google Analytics in section 8 and adds the Analytics choices control; the wording needs Ron's legal check.

## Test page views to exclude from campaign reporting (item 7)
Property 524752666, stream G-YRDCN8VZB6. Window: 2026-12-15 14:06:51 to about 14:09:40 AEST (04:06:51 to 04:09:40 UTC).
The first page load in the run was `_p=1797307611831` (14:06:51.831 AEST). The run took 2.6 minutes. The next run, at
14:10:04 AEST (`_p=1797307804885`), already blocked www.google.com/g/collect.

Sent to www.google.com/g/collect only (www.google-analytics.com was blocked). Each test used a fresh browser, so a new client id.

| # | page_location (dl) | page_referrer (dr) | page_title (dt) |
|---|---|---|---|
| 1 | https://www.cloudrent.me/?utm_source=facebook&utm_medium=paid_social&utm_campaign=dec2026_switch | https://news.test/ | Harness / |
| 2 | https://www.cloudrent.me/ | https://news.test/ | Harness / |
| 3 | https://www.cloudrent.me/pricing/ | https://www.cloudrent.me/ | Pricing \| CloudRent Pro |
| 4 | https://www.cloudrent.me/features/ | https://www.cloudrent.me/ | Features \| CloudRent Pro |
| 5 | https://www.cloudrent.me/ | https://www.cloudrent.me/ | CloudRent Pro |
| 6 | https://www.cloudrent.me/pricing/ | (none) | Harness /pricing/ |
| 7 | https://www.cloudrent.me/pricing/ | https://www.cloudrent.me/ | Harness /pricing/ |
| 8 | https://www.cloudrent.me/privacy/ | (none) | Harness /privacy/ |

- Row 1 is the one that touches campaign reporting: a facebook / paid_social / dec2026_switch session (1 user, 1 session).
- Rows 2 to 5 are one session referred by news.test. Rows 6 to 8 are direct sessions.
- Possibly also user_engagement events for the same sessions.
- Unknown whether www.google.com/g/collect feeds GA4 reports. If these appear: page title starts with "Harness", or referrer news.test, or the facebook / paid_social / dec2026_switch session in that window.
- No personal data in any of them (npa=1, gcs=G101, no user id or user-provided data).

## Production verification activity log (for exclusion from campaign reporting)
Every automated run blocks GA4 collection (www.google-analytics.com, region1, analytics.google.com, www.google.com/g/collect)
and the gtag.js diagnostics beacons (googletagmanager.com/td and /a), so a run is expected to create no GA4 events.
Anything that did reach Google is listed here.

| When (AEST) | What | Reached Google | GA4 events to exclude |
|---|---|---|---|
| 2026-12-15 14:06:51 to about 14:09:40 | Runtime test, www.google.com/g/collect not yet blocked | 8 page views (table above) | Yes: see "Test page views to exclude" |
| 2026-12-15 about 17:30 to 17:36 | Runtime test, /td not yet blocked | 1 tag diagnostics beacon for www.cloudrent.me/ | None (not a GA4 hit) |
| 2026-12-15 about 18:57 to 19:04 | Runtime test, /a not yet blocked | 5 tag diagnostics beacons, no page address | None (not a GA4 hit) |
| 2026-12-16 10:09:56 to 10:11:30 | app-production.ga4.spec.ts against app.cloudrent.me (hotfix merged as 2c869fe4, live bundle main-Clu18SeE.js): 10 passed | Nothing: 8 collection requests recorded and aborted, 0 diagnostics | None |
| 2026-12-16 and 17, times not recorded (Ron) | preview.ga4.spec.ts against the preview, served as www: 17 passed, then the 3 fixed tests passed on re-runs | Nothing: collection aborted by the recorder; the preview host itself runs in dry run | None |
| 2026-12-17 07:16:56 to 07:20:25 | production.ga4.spec.ts against www.cloudrent.me (dfdd162): 18 passed, 1 test fault (Google Fonts on /dollar-offer/) | Nothing: collection and diagnostics aborted | None |
| 2026-12-17 07:20:32 to 07:20:51 | production.ga4.spec.ts, /dollar-offer/ alone (diagnosis) | Nothing | None |
| 2026-12-17 07:22:22 to 07:22:56 | production.ga4.spec.ts, /dollar-offer/ and forms, after the fix: 2 passed | Nothing | None |
| 2026-12-17 07:24:53 to 07:26:29 | crosssite-production.ga4.spec.ts against both live sites: 3 passed | Nothing: 4 collection requests and 1 diagnostics beacon aborted | None |


## Network audit (item 3), 2026-12-15
Output: tasks/www-ga4-restore/network-audit.txt (tests/ga4/audit.ga4.spec.ts). Read-only; every collection endpoint blocked.
- Website runtime: page_view and user_engagement go to www.google-analytics.com/g/collect and www.google.com/g/collect. No cookies attached to either (a probe cookie on .google.com was not sent).
- Automatic parameters: v, tid, gtm, _p, gcs=G101, gcd, npa=1, dma, dma_cps, _eu (feature bitmask, constant AAAAAAQ), _geo, _rdi, are, cid (random client id from the _ga cookie), frm, ngs=1 (no Google signals), pscdl=denied, rcb, ul (browser language), _s, tag_exp, dl, dr, dt, sid, sct, seg, _tu, en, _fv, _ss, _nsi, _ee, _et, tfd. None carries a name, email, phone, typed text or a user id. The browser also sends its normal user-agent headers and the visitor's IP address with every request.
- App (production, unchanged): /switch reached from the website link reports dl=https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch and dr=https://www.cloudrent.me/. /switch/terms is measured. /, /login, /register and /try make no tag or collection requests. /switch with Global Privacy Control makes none.
- App finding (not analytics, not changed): /switch and /register load Google reCAPTCHA from www.google.com, and those requests carry the visitor's google.com cookies. Kept unchanged on Ron's instruction; see "Separate privacy review item: reCAPTCHA".

## Separate privacy review item: reCAPTCHA (app, open)
- Where: app.cloudrent.me /switch and /register load Google reCAPTCHA from www.google.com.
- What: those requests carry the visitor's own google.com cookies (seen in the read-only audit, 15 Dec 2026), so Google can link the visit to a signed-in Google account. Not analytics, and not covered by the analytics opt-out or Global Privacy Control.
- Status: unchanged on Ron's instruction. To review separately: disclosure in the app's privacy policy, and options (reCAPTCHA Enterprise, loading it only on submit, or another bot check).

## UTM values (item 6)
Superseded on 15 Dec 2026: Ron approved an exact allowlist (see the report below). Original finding:
The shared rule (isSafeParamValue) blocks @, spaces, capitals, phone numbers and long or mixed tokens. It cannot block
email-like text without @ (jane.smith.gmail.com), names (janesmith, jsmith1975), short tokens (a1b2c3d4e5f6g7h,
cs_live_a1b2c3) or addresses (12-smith-st-brisbane). Only an exact list of approved values can. Decision for Ron.

## Sitemap check (item 5)
tests/ga4/sitemap.ga4.spec.ts: production sitemap 83 pages, 80 measured, 3 deliberately not (/search, /links, /dollar-offer), none missing.

## Report: pre-production items 1 to 8 (2026-12-15, earlier)
Branch `feat/www-ga4-restore` at `369548f`, pushed. Preview built: https://cloudrent-website-htnj6yh3e-cloud-rent.vercel.app. Production still on 916b26c. App unchanged. No legacy GTM events restored.

Checks: tsc 0 errors (main 0). Vitest 33 passed. Playwright runtime 21 passed, sitemap 1 passed, 19 preview tests skipped (need the bypass secret).

1. Preview tests (Ron): Vercel, cloudrent-website, Settings, Deployment Protection, Protection Bypass for Automation, generate and copy. Then:
   ```
   cd ~/worktrees-website/www-ga4-restore
   read -rs "VERCEL_AUTOMATION_BYPASS_SECRET?Bypass secret: " && export VERCEL_AUTOMATION_BYPASS_SECRET && echo
   PREVIEW_URL=https://cloudrent-website-htnj6yh3e-cloud-rent.vercel.app npx playwright test --config=playwright.ga4.config.ts tests/ga4/preview.ga4.spec.ts
   unset VERCEL_AUTOMATION_BYPASS_SECRET
   ```
   The secret is never written to a file and is sent only to the preview host.
2. Privacy wording (for approval): section 8 gains "Google Analytics: Visit statistics for this website (see Analytics choices below)". New subsection "Analytics choices": "We use Google Analytics to count visits to the public pages of this website. It records the page, the address of the website you came from (not the page) and approved campaign tags. It does not collect names, email addresses or anything you type, and Google advertising features are off. Analytics is off when your browser sends a Global Privacy Control or Do Not Track signal." Status lines: "Analytics is on in this browser." (Turn off analytics), "Analytics is off in this browser." (Turn on analytics), "Analytics is off because your browser sends a Global Privacy Control or Do Not Track signal.", "Analytics is not used on this version of the website."
3. App network audit (read-only, all collection blocked): /switch and /switch/terms send page_view and user_engagement to www.google-analytics.com and www.google.com/g/collect. /, /login, /register, /try send nothing. /switch with GPC sends nothing. Separate finding: reCAPTCHA on /switch and /register carries google.com cookies. Output: tasks/www-ga4-restore/network-audit.txt.
4. Untagged visitors get https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch. Verified in production: the app reported that dl and dr=https://www.cloudrent.me/.
5. Sitemap check: tests/ga4/sitemap.ga4.spec.ts. Production: 83 pages, 80 measured, 3 deliberately not (/search, /links, /dollar-offer), none missing.
6. UTM values: not confirmed. The shared format rule blocks @, spaces, capitals, phone numbers and long tokens, but passes jane.smith.gmail.com, janesmith, jsmith1975, a1b2c3d4e5f6g7h, cs_live_a1b2c3, 12-smith-st-brisbane. Only an exact approved-value list can guarantee it. Decision for Ron.
7. Test page views: 8, on 2026-12-15 14:06:51 to about 14:09:40 AEST (04:06:51 to 04:09:40 UTC), to www.google.com/g/collect only. One facebook / paid_social / dec2026_switch session; the rest news.test referral and direct. Identify by title "Harness", referrer news.test, or that session in the window. Table above.
8. Automatic parameters: all captured; none carries a name, email, phone, typed text, user id or user-provided data. No cookies on collection requests. IP address and user-agent go with every request.

Decisions for Ron: approve the privacy wording; choose an exact UTM allowlist (with values) or keep the shared format rule; run the preview tests.

## Report: final changes before production (2026-12-15, earlier)
Branch `feat/www-ga4-restore` at `134a9bd`, pushed; Vercel preview built: https://cloudrent-website-jv64i3l9c-cloud-rent.vercel.app. Worktree `~/worktrees-website/www-ga4-restore`. Production still on 916b26c. The CloudRent app is unchanged. No legacy GTM events restored. reCAPTCHA unchanged.

### 1. Exact UTM value allowlist
- Central file `src/analytics/approvedCampaignValues.ts`: `APPROVED_CAMPAIGN_VALUES` (frozen), `isApprovedCampaignValue`, `approvedCampaignSearch`.
  - utm_source: website, brevo, linkedin, facebook, instagram, google, youtube, chatgpt.com
  - utm_medium: referral, email, social, organic, paid_social, cpc
  - utm_campaign: dec2026_switch
  - utm_id: not listed, so always dropped. utm_term and utm_content were never kept.
- Exact match: another case, spacing, prefix or suffix is dropped. Each unknown value is dropped on its own; approved values beside it stay.
- Applied before anything reaches Google, in `src/analytics/wwwAnalyticsPolicy.ts`:
  - `wwwPageLocation` (GA4 page_location)
  - new `wwwCleanRelativeUrl`, used by `cleanAddressBar` in `src/analytics/googleAnalytics.ts`, so an unknown value is gone from the address bar before gtag.js loads
  - `campaignUtms` and `switchCampaignUrl` (the Switch link; a campaign arrival needs an approved utm_source).
- The shared mirror `googleTagPolicy.ts` is untouched, so the parity test with the app still holds.

### 2. Regression tests
- `tests/int/ga4-policy.int.spec.ts`, "exact campaign value allowlist": the problem values from the earlier report (jane.smith.gmail.com, janesmith, jane_smith, jsmith1975, a1b2c3d4e5f6g7h, deadbeefcafebabe, a 26-letter string, cs_live_a1b2c3, 12-smith-st-brisbane, qld-4000). Each one passes the shared format rule and is dropped from page_location, the address bar, the stored campaign and the Switch link, under every UTM parameter. Also: the list is exactly as approved, the default Switch link is approved, exactness (Facebook, chatgpt, www.chatgpt.com, dec2026-switch...), utm_id dropped, prototype keys refused.
- `tests/ga4/runtime.ga4.spec.ts`: real gtag.js with jane.smith.gmail.com, jsmith1975, Facebook, 12-smith-st-brisbane and cs_live_a1b2c3 in the URL. None appears in any GA4 request or the address bar, and the Switch link stays the default.
- `tests/ga4/runtime.ga4.spec.ts`: cookies are exactly `_ga` and `_ga_YRDCN8VZB6`, on .cloudrent.me, at most two years. Chromium caps them at 400 days.
- `tests/ga4/preview.ga4.spec.ts` (Ron, with the bypass secret): unknown values dropped on the real build, and the privacy page shows the new disclosures. The preview suite is now 20 tests.

### 3. Privacy policy (src/app/(frontend)/privacy/page.tsx, src/components/AnalyticsChoice/index.tsx)
- "Last updated: December 2026".
- 2.2 Cookies: "We use cookies and similar technologies to maintain sessions and improve user experience. On this website, Google Analytics also uses cookies to count visits (see Analytics choices)." with a link to the section. 2.2 already lists "Device Information: Browser type, operating system, device identifiers, and IP address."
- Section 8 unchanged: "Google Analytics: Visit statistics for this website (see Analytics choices below)".
- Analytics choices:
  > We use Google Analytics to count visits to the public pages of this website. It records the page, the address of the website you came from (not the page) and approved campaign tags. Like any website request, it also receives standard browser and device information, such as browser type, operating system, language and IP address. Google uses the IP address to estimate your approximate location and states that Google Analytics does not log or store IP addresses. Google may process this information outside Australia.
  >
  > Google Analytics sets two cookies on cloudrent.me, _ga and _ga_YRDCN8VZB6. They hold a random identifier that tells repeat visits apart and last up to two years. Analytics does not collect names, email addresses or anything you type, and Google advertising features are off.
  >
  > Analytics is off when your browser sends a Global Privacy Control or Do Not Track signal. If you turn analytics off below, it stops in this browser and its cookies are removed.
- Status lines and buttons unchanged.

Review of the disclosures:
- **Cookies:** before this change the policy said cookies "maintain sessions and improve user experience" and did not name analytics cookies. Both are now covered. Names, domain and lifetime were measured in the browser test.
- **IP address:** it was listed only under device information. The analytics section now says what Google does with it.
  - "Does not log or store IP addresses" is Google's own published statement about GA4, not something we can test. Please confirm you are comfortable relying on it.
  - "Outside Australia" is there for APP 8 cross-border disclosure.
- **Cookie domain:** the cookies are set on .cloudrent.me, so app.cloudrent.me can read them as well. The app's /switch tag uses the same stream, which links a website visit with the /switch visit that follows. The website text does not mention this. You may want the app's privacy notice to say so.
- **Optional:** cookie lifetime could be shortened with the gtag `cookie_expires` setting, for example to 13 months. Not done.

### 4. Test page views to exclude from campaign reporting
Recorded in "Test page views to exclude from campaign reporting (item 7)" above.
- **Where and when:** property 524752666, G-YRDCN8VZB6, 2026-12-15 14:06:51 to about 14:09:40 AEST (04:06:51 to 04:09:40 UTC). Eight page views, sent to www.google.com/g/collect only.
- **Campaign row:** one facebook / paid_social / dec2026_switch session.
- **The rest:** one news.test referral session (4 page views) and three direct page views.
- **How to identify them:** title starting "Harness", referrer news.test, or that facebook session in the window.

### 5. reCAPTCHA
This is recorded as a separate open privacy review item ("Separate privacy review item: reCAPTCHA", above). It is unchanged.

### 6. App recommendation (separate, app unchanged)
`tasks/www-ga4-restore/app-analytics-hotfix.md`:
- Use the same exact list in the app's `shared/analytics/googleTagPolicy.ts` `cleanSearch`, which feeds page_location and the address bar. Keep the format rule as a second check and drop utm_id.
- Leave the CRM first-party attribution (`getFirstPartySearch`) alone.
- Add the same regression cases.
- Mirror the list to the website so there is one source of truth.
- Schedule it after the website deployment. It falls under the V1 freeze, so it needs the hotfix lane or a recorded exception.

### Checks (raw)
- `npx tsc --noEmit 2>&1 | grep -c "error TS"`: 0 (main 0).
- `npx vitest run tests/int/ga4-policy.int.spec.ts tests/int/dec2026-switch.int.spec.ts`: "Tests  41 passed (41)".
- `npx playwright test --config=playwright.ga4.config.ts tests/ga4/runtime.ga4.spec.ts tests/ga4/sitemap.ga4.spec.ts tests/ga4/preview.ga4.spec.ts`: "20 skipped, 24 passed (2.8m)". Every collection endpoint was blocked. Output is in tasks/www-ga4-restore/runtime-network-test.txt. Sitemap: 83 pages, 80 measured, 3 deliberately not, none missing.
- eslint on the changed files: clean.

### Next
1. Ron runs the 20 preview tests on the new preview with the bypass secret:
   ```
   cd ~/worktrees-website/www-ga4-restore
   read -rs "VERCEL_AUTOMATION_BYPASS_SECRET?Bypass secret: " && export VERCEL_AUTOMATION_BYPASS_SECRET && echo
   PREVIEW_URL=https://cloudrent-website-jv64i3l9c-cloud-rent.vercel.app npx playwright test --config=playwright.ga4.config.ts tests/ga4/preview.ga4.spec.ts
   unset VERCEL_AUTOMATION_BYPASS_SECRET
   ```
2. Ron approves the final privacy wording.
3. I prepare the branch for merge.
4. Ron approves production and deploys.

## Report: shared cookies, cross-site opt-out, merge preparation (2026-12-15, earlier)
Branch `feat/www-ga4-restore`, worktree `~/worktrees-website/www-ga4-restore`. origin/main has not moved (916b26c), so the branch merges cleanly. Production unchanged. App, reCAPTCHA and legacy conversion events unchanged.

### 1. Does the opt-out apply across both subdomains? It did not; the website side is now fixed
- Before this change, the opt-out did not carry across:
  - Both sites stored it in localStorage under `cr-analytics-consent`, and localStorage is per host.
  - Read-only review of the app at f471e5a8: `client/src/lib/googleTag.ts:105` (consent) and `:279` (`getAnalyticsChoice`) read localStorage only, and `:301` `setAnalyticsOptOut` writes it only.
  - So an opt-out on www was not seen on app.cloudrent.me/switch, and analytics would run there.
  - Global Privacy Control and Do Not Track already applied on both, because they are browser signals.
- Website change, in `src/analytics/wwwAnalyticsPolicy.ts` and `src/analytics/googleAnalytics.ts`:
  - The opt-out now also writes `cr_analytics_optout=1; Path=/; Domain=cloudrent.me; Max-Age=34560000; SameSite=Lax; Secure`. It holds no identifier.
  - The website treats the cookie as an opt-out, whichever site set it.
  - Opting back in removes the cookie.
  - A standing opt-out is rewritten on each visit, so it does not lapse after 400 days.
- **Remaining gap:** the app must read and write the same cookie. That is in the app hotfix brief.
  - Until the hotfix is live, an opt-out on www is still not honoured on /switch.
  - Deploy the app hotfix before, or together with, the website.
- Tests:
  - Unit tests check the domain, the cookie string, and that only the exact value counts.
  - A browser test shows that opting out on www sets the cookie on .cloudrent.me and that the cookie is sent to app.cloudrent.me/switch.
  - The same test shows a visitor carrying only the cookie, as if opted out on the app, gets nothing on www, and that opting back in removes the cookie.
  - The preview and production checks cover the cookie too.

### 2. Shared analytics cookie disclosure (src/components/AnalyticsChoice/index.tsx)
The second and third paragraphs of Analytics choices now read:
> Google Analytics sets two cookies on cloudrent.me, _ga and _ga_YRDCN8VZB6. They are shared by this website (www.cloudrent.me) and selected public marketing pages on app.cloudrent.me, such as our Switch offer page, so we can see when a visitor to this website goes on to one of those pages. On those app pages it also counts when an enquiry is sent, with the campaign and the number of users you selected, but not what you wrote. The cookies hold a random identifier that tells repeat visits apart and last up to two years. Analytics does not collect names, email addresses or anything you type, and Google advertising features are off.
>
> Analytics is off when your browser sends a Global Privacy Control or Do Not Track signal. If you turn analytics off below, it stops in this browser on this website and on those app pages, and its cookies are removed. We remember your choice with a cookie named cr_analytics_optout, which holds no identifier.

The first paragraph (browser and device information, IP address, outside Australia) is unchanged, as you approved it.

- The enquiry sentence describes the app's `lead_submit` event (`cr_campaign_id`, `user_count_band`, `shared/analytics/googleTagPolicy.ts:309`).
- Both app Switch pages link to this policy.
- "On those app pages" becomes true only once the app hotfix is live.

### 3. App privacy notice: recorded for the separate hotfix
The brief is `tasks/www-ga4-restore/app-analytics-hotfix.md`. It was renamed from app-utm-allowlist-recommendation.md and now covers:
1. **Shared opt-out:** read and write `cr_analytics_optout`, with tests.
2. **Exact UTM allowlist:** the same list, plus the problem-value tests.
3. **App notice wording in `client/src/components/campaigns/AnalyticsChoice.tsx`:**
   - On: "This page uses Google Analytics to count visits and enquiries, with cookies shared with www.cloudrent.me. No advertising cookies, and nothing you type is sent." plus a Privacy Policy link to /privacy/#analytics.
   - Off: add "This choice also applies on www.cloudrent.me."

The brief also proposes `hotfix/analytics-allowlist` (`wt new hotfix-analytics-allowlist`) and the deploy order. reCAPTCHA stays a separate item.

### 4. New finding: gtag.js tag diagnostics beacon
- **What happened:** one browser test run failed because gtag.js sent `https://www.googletagmanager.com/td?id=G-YRDCN8VZB6&...&dl=www.cloudrent.me%2F...`. That is Google's sampled tag diagnostics beacon.
- **What it carries:** the tag version, experiment ids, and the page host and path. No client id, no event and no query.
- **Effect on reports:** it is not a GA4 hit and does not appear in reports. The test caught it because only the gtag.js load and collection requests are allowed.
- **Does it reach Google:** it did on that run, about 17:30 to 17:36 AEST on 15 Dec, one beacon for www.cloudrent.me/. It creates no GA4 event, so there is nothing to exclude from campaign reporting.
- **In production:** real visitors' browsers will send it occasionally. It cannot be configured off from gtag, and it carries no personal data.
- **Tests now:** every suite (`tests/ga4/network.ts`) records and aborts `/td`, and fails if a beacon carries a query, a fragment, a client id or anything personal.

### 5. Post-deployment verification (prepared; run after your deploy)
`tests/ga4/production.ga4.spec.ts`, 19 tests against live www.cloudrent.me. Every GA4 collection request and diagnostics beacon is recorded and aborted, and Ads, GTM containers and Clarity are blocked. It is expected to create no GA4 events. It covers:
- Clean page views: location, origin-only referrer, consent state, and one view per page through the header.
- Campaign attribution: campaign landing, Switch links keep the campaign, unknown values dropped, untagged visitors get the website/referral link.
- Sensitive and unlisted routes send nothing: admin, preview, API, search, embed, links, help, dollar-offer.
- No GTM, Ads or Clarity, in the requests or in the served HTML.
- Privacy preferences: Global Privacy Control, Do Not Track, the shared opt-out cookie, and the opt-out button.
- Forms: contact, demo and trial render, and the booking settings API returns 200. Nothing is submitted.

Run:
```
cd ~/worktrees-website/www-ga4-restore
PRODUCTION_CHECK=1 npx playwright test --config=playwright.ga4.config.ts tests/ga4/production.ga4.spec.ts
```
I will record the run window here. If any GA4 event ever reaches Google (none should), it goes in "Test page views to exclude".

### Checks (raw)
- `npx tsc --noEmit 2>&1 | grep -c "error TS"`: 0 (main 0).
- `npx vitest run tests/int/ga4-policy.int.spec.ts tests/int/dec2026-switch.int.spec.ts`: "Tests  44 passed (44)".
- `npx playwright test --config=playwright.ga4.config.ts`: "39 skipped, 27 passed (5.3m)".
  - The 27 are runtime 24, sitemap 1 and audit 2.
  - The 39 skipped are the 20 preview tests (need the bypass secret) and the 19 production tests (run after deploy).
  - Output is in tasks/www-ga4-restore/runtime-network-test.txt.
- eslint on the changed files: no errors. Two warnings in tests/e2e/frontend.e2e.spec.ts, which this branch does not touch.
- `git merge-tree HEAD origin/main`: clean, and origin/main has no new commits.

### Merge and deployment (Ron)
1. Run the 20 preview tests on the preview for `683949c`, with the bypass secret:
   ```
   cd ~/worktrees-website/www-ga4-restore
   read -rs "VERCEL_AUTOMATION_BYPASS_SECRET?Bypass secret: " && export VERCEL_AUTOMATION_BYPASS_SECRET && echo
   PREVIEW_URL=https://cloudrent-website-iuqdaqfsn-cloud-rent.vercel.app npx playwright test --config=playwright.ga4.config.ts tests/ga4/preview.ga4.spec.ts
   unset VERCEL_AUTOMATION_BYPASS_SECRET
   ```
2. Deploy the app hotfix (`tasks/www-ga4-restore/app-analytics-hotfix.md`) first, or decide to accept the opt-out gap on /switch until it ships.
3. Merge `feat/www-ga4-restore` into main with `--no-ff`. Vercel deploys production from main.
4. Run the production check above and send me the output. I record the window and any events.
5. Optional: remove the unused NEXT_PUBLIC_GTM_ID Vercel env var.

## Report: app hotfix first, website aligned to it (2026-12-15)
Website branch `feat/www-ga4-restore`, worktree `~/worktrees-website/www-ga4-restore`. Not merged, not deployed. The website waits for the app hotfix to be live and verified.

App hotfix: cloudrent-pro `hotfix/analytics-allowlist` at `8b9fd9df`, pushed, not merged. Its full report is in cloudrent-pro `tasks/hotfix-analytics-allowlist.md` (`wt report hotfix-analytics-allowlist`).

### Website changes in this round
- **One source of truth with the app:**
  - `src/analytics/googleTagPolicy.ts` is regenerated from the hotfix policy. It is verbatim, and the parity test checks it.
  - `src/analytics/approvedCampaignValues.ts` is now a whole-file copy of the app's, with a new parity test.
  - The website's own `approvedCampaignSearch`, `wwwCleanRelativeUrl` and opt-out helpers are removed. page_location, the address bar and the Switch link use the mirrored `cleanSearch` and `cleanRelativeUrl`.
- **Shared choice, same rules as the app** (`src/analytics/googleAnalytics.ts`):
  - Cookie "1" means off and "0" means turned back on. Turning back on no longer deletes the cookie, so an old local opt-out on the other site cannot bring it back.
  - `storedChoicePlan` migrates and renews the choice.
  - `watchChoice` re-checks on focus, visibility, cookie changes and every second.
  - `stopMeasuring` stops a page that is already open. Once analytics has been off in a document, it stays off until a new page load.
  - Turning back on does nothing under GPC or DNT.
  - `subscribeAnalyticsChoice` lets the /privacy control follow changes made in other tabs and on the app.
- **New finding, now blocked:** gtag.js also sends a sampled `googletagmanager.com/a` diagnostics beacon. It carries the tag version and execution codes only: no page, no client id, no event. One test run let 5 through at about 18:57 to 19:04 AEST. They are not GA4 hits, so there is nothing to exclude. Every suite now records and aborts `/a` and `/td`.

### Tests
- **Unit:** `CLOUDRENT_PRO_DIR=~/worktrees/hotfix-analytics-allowlist npx vitest run tests/int/ga4-policy.int.spec.ts tests/int/dec2026-switch.int.spec.ts` gives "Tests  44 passed (44)". That includes both parity tests against the hotfix.
- **Cross-site** (`tests/ga4/crosssite.ga4.spec.ts`, new, needs `APP_DIST`): the website runtime on www plus a production-mode build of the app hotfix on app.cloudrent.me, in one browser. 10 tests, run twice, all passed. They cover:
  - opting out and back on in both directions
  - open tabs in both directions, including the notice updating and no restart after turning back on
  - migration of a pre-hotfix local opt-out, and a cleared cookie
  - GPC and DNT never overridden
- **App production check** (`tests/ga4/app-production.ga4.spec.ts`, new): 10 tests, run after the app deploy. They passed against the local build. They check:
  - a clean page view and the notice wording and link
  - unknown values dropped
  - the www opt-out honoured
  - a legacy opt-out migrated
  - the buttons writing "1" and "0"
  - GPC
  - untagged pages /, /login, /register and /try sending nothing
- **Full run** with `APP_DIST`: "39 skipped, 37 passed (7.4m)".
  - The 37 are runtime 24, sitemap 1, audit 2 and cross-site 10.
  - The 39 skipped are 20 preview tests (bypass secret) and 19 website production checks.
  - Output is in tasks/www-ga4-restore/runtime-network-test.txt.
- `npx tsc --noEmit`: 0 errors. eslint on the changed files: no errors.

### Pre-merge checks for the app hotfix (16 Dec 2026)
New tests in `tests/ga4/crosssite.ga4.spec.ts` (now 18), run twice against a fresh build of the hotfix: "36 passed (7.9m)".
- lead_submit after a cross-tab opt-out: a control that sees the event, then suppression after an opt-out on www, in another app tab, and while the enquiry is in flight. The enquiry endpoints are answered by the test; no enquiry reaches the API or the CRM.
- The shared cookie is Secure, SameSite=Lax, Path=/, Domain=.cloudrent.me, 400 days, from both sites.
- Sensitive and untagged routes on both sites send nothing with no cookie, "0" or "1".
Details in cloudrent-pro tasks/hotfix-analytics-allowlist.md.

### Preview tests, first run (Ron, 16 Dec 2026): 17 passed, 3 failed, all three test faults
- Search: the Search link is in the top bar above `<header>`; the selector looked inside `<header>`. Now any visible `/search` link.
- Forms: /demo/ keeps making requests and never goes network-idle (timeout after /contact/ had passed). /demo/ and /trial/ now wait for load.
- Script weight: the recorder aborts gtm.js, so production counted 0 bytes. The test now checks which tag scripts load (production GTM-T74BM7NG; preview gtag.js for G-YRDCN8VZB6 only) and records sizes without comparing them.
- Finding: gtag.js is larger than the paused GTM container on its own: 163,539 against 121,307 bytes compressed (480,866 against 357,027 uncompressed), about 42 KB more per first visit. Before the tags were paused, GTM also loaded gtag.js for the GA4 tag, plus Clarity, so the new set-up is lighter than the one that ran before the pause.

### Production verification activity
Logged in "Production verification activity log" above, including the two diagnostics-beacon runs. Each post-deploy check is added there with its window when it runs.

### Order (Ron)
1. Review and merge the app hotfix, then deploy the app to production.
2. App check: `APP_PRODUCTION_CHECK=1 npx playwright test --config=playwright.ga4.config.ts tests/ga4/app-production.ga4.spec.ts`. Send me the output.
3. Website preview tests, 20, on the preview for `94dd01b` (https://cloudrent-website-e773ebj4a-cloud-rent.vercel.app), with the bypass secret:
   ```
   cd ~/worktrees-website/www-ga4-restore
   read -rs "VERCEL_AUTOMATION_BYPASS_SECRET?Bypass secret: " && export VERCEL_AUTOMATION_BYPASS_SECRET && echo
   PREVIEW_URL=https://cloudrent-website-e773ebj4a-cloud-rent.vercel.app npx playwright test --config=playwright.ga4.config.ts tests/ga4/preview.ga4.spec.ts
   unset VERCEL_AUTOMATION_BYPASS_SECRET
   ```
4. Merge `feat/www-ga4-restore` into main with `--no-ff`. Vercel deploys production.
5. Website check: `PRODUCTION_CHECK=1 npx playwright test --config=playwright.ga4.config.ts tests/ga4/production.ga4.spec.ts`. Send me the output.

Once the hotfix is on cloudrent-pro main, the website parity tests pass against `~/cloudrent-pro` again without `CLOUDRENT_PRO_DIR`, after ~/cloudrent-pro is updated to main.

<!-- REPORT START -->
## Report: deployed and verified in production, project closed (2026-12-17)

### Final versions
- App: cloudrent-pro main merge `2c869fe4` (hotfix/analytics-allowlist, 16 Dec 06:44 AEST), live on app.cloudrent.me with bundle `main-Clu18SeE.js` (checked 16 Dec and 17 Dec). The API version endpoint was not read by CC (blocked by cc-guard); later hotfix merges on main also contain it.
- Website: cloudrent-website main merge `dfdd162` (feat/www-ga4-restore), Vercel production deploy successful 17 Dec. Served HTML has no GTM-T74BM7NG, gtm.js, Ads or Clarity.

### Production verification, all with collection and diagnostics aborted
| Check | Result |
|---|---|
| App production check (app-production.ga4.spec.ts), 16 Dec 10:09:56 to 10:11:30 | 10 passed |
| Website preview tests (preview.ga4.spec.ts, Ron) | 20 passed (17 first run; 3 test faults fixed and re-run) |
| Website production check (production.ga4.spec.ts), 17 Dec 07:16:56 to 07:22:56 | 19 passed (1 test fault fixed and re-run) |
| Cross-subdomain opt-out on the live sites (crosssite-production.ga4.spec.ts), 17 Dec 07:24:53 to 07:26:29 | 3 passed |

Covered:
- Clean page views and campaign attribution: the approved values are kept, and unknown values are dropped.
- Sensitive routes on both sites send nothing.
- No GTM, Ads or Clarity.
- GPC, DNT and the opt-out are respected, both sites in both directions, including tabs that are already open.
- Forms render, and the booking settings load. Nothing was submitted.

### Reporting exclusions (final)
- The only GA4 events to exclude are the 8 page views of 15 Dec 2026, 14:06:51 to about 14:09:40 AEST (see "Test page views to exclude from campaign reporting (item 7)").
- No other verification run sent anything to GA4. The full log is in "Production verification activity log".

### Test faults fixed during verification (no site or app code changed)
- **Search test:** the Search link is in the top bar, not inside `<header>`.
- **Forms test:** `/demo/` is never network-idle and has no `<main>`. The test now checks the heading and the booking calendar.
- **Tag scripts test:** the recorder blocked `gtm.js`, so production counted 0 bytes. The test now checks which scripts load and records their sizes.
  - Finding: gtag.js is 163,539 bytes compressed, against 121,307 for the paused GTM container.
- **Preview proxy:** a Playwright error printed the Vercel bypass secret (in Ron's terminal and in the CC conversation). Errors no longer include it. Ron is replacing the secret now that the tests have passed.
- **Production check, `/dollar-offer/`:** it loads Google Fonts, and has done since before this work. Fonts are not analytics, and the check now allows them.

### Separate follow-ups (not part of this project)
- **Privacy review:** reCAPTCHA (recorded earlier) and Google Fonts. `/dollar-offer/` imports `fonts.googleapis.com`, and the layouts preconnect to it, which sends the visitor's IP to Google.
- **TypeScript errors in the app:** roadmap CR-077.
- **Test-only commits on feat/www-ga4-restore after the merge** (fixes above and the new cross-site production check): merge when convenient. No site change.

Analytics remediation: closed, 17 Dec 2026.
<!-- REPORT END -->
