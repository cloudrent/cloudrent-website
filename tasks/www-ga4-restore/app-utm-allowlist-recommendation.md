# Recommendation: exact UTM allowlist for the CloudRent app

Status: recommendation only. Nothing in the app has changed. To be scheduled after the website deployment, on its own
branch, with Ron's approval (the app is under the V1 freeze: this would go through the hotfix lane or a recorded exception).

## Why
The website now sends only exact approved values (`src/analytics/approvedCampaignValues.ts`, approved 15 Dec 2026).
The app's Switch tag (cloudrent-pro f471e5a8, `shared/analytics/googleTagPolicy.ts`) still uses the format rule
`isSafeParamValue`. That rule passes values such as `jane.smith.gmail.com`, `janesmith`, `jsmith1975`,
`a1b2c3d4e5f6g7h`, `cs_live_a1b2c3` and `12-smith-st-brisbane`, so a hand-built or mail-merged link to
app.cloudrent.me/switch could still send them to GA4 G-YRDCN8VZB6.

## Where the app sends campaign values to Google (read-only review)
- `shared/analytics/googleTagPolicy.ts:141` `cleanSearch` (uses `SAFE_QUERY_PARAMS` and `isSafeParamValue`), used by
  - `:164` `cleanRelativeUrl`: the address bar of a tagged document (`client/src/lib/googleTag.ts:181`, `:211`, and the
    history patch at `googleTagPolicy.ts:266`)
  - `:173` `isCleanTaggedUrl`
  - `:178` `pageLocation`: the GA4 page_location.
- Not sent to Google: `client/src/lib/googleTag.ts:342` `getFirstPartySearch` feeds the CRM's first-touch attribution
  (`client/src/components/campaigns/attribution.ts`). It keeps the URL as opened. Leave it as it is; whether the CRM
  should also restrict values is a separate decision.

## Proposed change
1. Add `shared/analytics/approvedCampaignValues.ts` in the app with the same list as the website:
   - utm_source: website, brevo, linkedin, facebook, instagram, google, youtube, chatgpt.com
   - utm_medium: referral, email, social, organic, paid_social, cpc
   - utm_campaign: dec2026_switch
   - no utm_id until a value is approved.
2. In `cleanSearch`, keep a parameter only when its exact value is on that list. Keep `isSafeParamValue` as a second
   check, so a future list entry that looks like an identifier is still refused. Drop `utm_id` from `SAFE_QUERY_PARAMS`.
3. Tests in `shared/__tests__/googleTagPolicy.test.ts`: the same problem values as the website tests
   (`tests/int/ga4-policy.int.spec.ts`, "exact campaign value allowlist"), exactness (case, prefix, suffix, encoding),
   `utm_id` dropped, and the website's default Switch link (`utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch`) kept.
4. Make the list one source of truth: the website mirrors `approvedCampaignValues.ts` verbatim, like
   `googleTagPolicy.ts`, and its parity test checks both files. Until then, a change to either list needs the same change
   in the other.

## Effects to check
- The website mirror parity test (`tests/int/ga4-policy.int.spec.ts`, "mirror of the app policy") will fail when the
  app's `cleanSearch` changes. Update the website mirror in the same release window.
- Links with values not on the list still open /switch; GA4 receives them without those values, so a visit
  without an approved source is attributed by its referrer. Adding a new campaign, source or medium needs a list change in both places before it is used.
- No change to consent, the tagged paths, reCAPTCHA or the CRM attribution.
