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
- [ ] Vercel preview built and reviewed (Ron).
- [ ] Preview integration test run with the bypass secret (Ron).
- [ ] Production deploy (Ron's approval).

## Results (2026-12-15)
- `npx tsc --noEmit 2>&1 | grep -c "error TS"`: 0 on 916b26c, 0 on this branch (tests included).
- Unit: `vitest run tests/int/ga4-policy.int.spec.ts tests/int/dec2026-switch.int.spec.ts`: 33 passed. The mirror check ran against cloudrent-pro f471e5a8.
- Browser network test: `playwright test --config=playwright.ga4.config.ts`: 21 passed (plus sitemap 1 passed), 19 preview tests skipped (need PREVIEW_URL and the bypass secret). Output: tasks/www-ga4-restore/runtime-network-test.txt.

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

## Network audit (item 3), 2026-12-15
Output: tasks/www-ga4-restore/network-audit.txt (tests/ga4/audit.ga4.spec.ts). Read-only; every collection endpoint blocked.
- Website runtime: page_view and user_engagement go to www.google-analytics.com/g/collect and www.google.com/g/collect. No cookies attached to either (a probe cookie on .google.com was not sent).
- Automatic parameters: v, tid, gtm, _p, gcs=G101, gcd, npa=1, dma, dma_cps, _eu (feature bitmask, constant AAAAAAQ), _geo, _rdi, are, cid (random client id from the _ga cookie), frm, ngs=1 (no Google signals), pscdl=denied, rcb, ul (browser language), _s, tag_exp, dl, dr, dt, sid, sct, seg, _tu, en, _fv, _ss, _nsi, _ee, _et, tfd. None carries a name, email, phone, typed text or a user id. The browser also sends its normal user-agent headers and the visitor's IP address with every request.
- App (production, unchanged): /switch reached from the website link reports dl=https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch and dr=https://www.cloudrent.me/. /switch/terms is measured. /, /login, /register and /try make no tag or collection requests. /switch with Global Privacy Control makes none.
- App finding (not analytics, not changed): /switch and /register load Google reCAPTCHA from www.google.com, and those requests carry the visitor's google.com cookies.

## UTM values (item 6)
The shared rule (isSafeParamValue) blocks @, spaces, capitals, phone numbers and long or mixed tokens. It cannot block
email-like text without @ (jane.smith.gmail.com), names (janesmith, jsmith1975), short tokens (a1b2c3d4e5f6g7h,
cs_live_a1b2c3) or addresses (12-smith-st-brisbane). Only an exact list of approved values can. Decision for Ron.

## Sitemap check (item 5)
tests/ga4/sitemap.ga4.spec.ts: production sitemap 83 pages, 80 measured, 3 deliberately not (/search, /links, /dollar-offer), none missing.

<!-- REPORT START -->
## Report: pre-production items 1 to 8 (2026-12-15)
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
<!-- REPORT END -->
