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
- Unit: `vitest run tests/int/ga4-policy.int.spec.ts tests/int/dec2026-switch.int.spec.ts`: 32 passed. The mirror check ran against cloudrent-pro f471e5a8.
- Browser network test: `playwright test --config=playwright.ga4.config.ts`: 21 passed, 18 preview tests skipped (need PREVIEW_URL and the bypass secret). Output: tasks/www-ga4-restore/runtime-network-test.txt.

## Findings for Ron
- gtag.js sends each GA4 hit to three endpoints: www.google-analytics.com/g/collect and region1 variants, and www.google.com/g/collect. The first test run blocked only google-analytics.com, so about 8 test page views (titles "Harness /", "Pricing | CloudRent Pro", "Features | CloudRent Pro", "CloudRent Pro", "Harness /pricing/", "Harness /privacy/", around 14:05-14:15 AEST) reached www.google.com/g/collect. No personal data (npa=1, gcs=G101). Every later run blocks all three.
- Not verified: the app's /switch tag uses the same gtag config, so it probably sends the same www.google.com copy. Worth checking in the app's next network probe.
- Legacy dataLayer pushes (contact submit, demo booking, popups, video, scorecard, AI check) are now inert: those GA4 events were GTM-only and are not recorded until approved again.
- Vercel env var NEXT_PUBLIC_GTM_ID, if set, is now unused and can be removed.
- The privacy policy text names Google Analytics in section 8 and adds the Analytics choices control; the wording needs Ron's legal check.
