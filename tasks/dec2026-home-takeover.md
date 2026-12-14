# dec2026-home-takeover

Branch `feat/dec2026-home-takeover`, worktree `~/worktrees-website/dec2026-home-takeover`, base `origin/main` 1538ec8.
Temporary Switch Smarter. Save for Life. takeover of the home page `/` on www.cloudrent.me. Marketing work, outside the V1 freeze (Ron, 2026-12-14).

## Plan

### Configuration and expiry
- [x] `src/campaigns/dec2026Switch.ts`: `HOME_TAKEOVER_ENABLED = true`, `OFFER_ENDS_AT = '2026-12-31T23:59:59+10:00'`, `CAMPAIGN_URL` (fixed UTMs), price, terms and label constants copied from cloudrent-pro `shared/campaigns/dec2026Switch.ts`, and `isHomeTakeoverLive(now)`.
- [x] `useHomeTakeoverLive()` hook. The server render decides first. The page uses ISR (`revalidate = 3600`), so a client effect also checks the clock and reverts to the original hero once the deadline passes. Expired pricing is never shown, even from a stale cached page.
- [x] To end the campaign early, set `HOME_TAKEOVER_ENABLED = false`. `HeroSection` is untouched and comes back as-is.

### Home page (`src/app/(frontend)/HomePageClient.tsx`)
- [x] Live: `<SwitchHomeHero />`, then the credibility strip (existing `LogoMarquee` and `IntegrationsRow`, unchanged), then `<SwitchMigrationSection />`, then the existing sections unchanged.
- [x] Not live: the current `<HeroSection variant="homepage" />` exactly as today.
- [x] `WhatChangesSection` "Start Your $1 First Month" CTA: when live, swap it for a "Secure My Offer" campaign CTA through a new optional prop. Other pages that use the component keep the default.

### Campaign components (`src/components/campaigns/dec2026Switch/`)
- [x] `SwitchHomeHero.tsx`, a port of the /switch hero: offer pill, H1 "Switch Smarter. Save for Life.", 34% lifetime saving, $85 vs struck-through $129 per user/month, CTA, AI-assisted migration reassurance, January 2027 onboarding, lifetime condition, GST note and closing date, Australian Made logo, excavator background and laptop image. Same copy and artwork. The CTA is a link, not a scroll-to-form.
- [x] `SwitchMigrationSection.tsx`: "Your legacy software shouldn't hold your business hostage.", the five migration categories, the scope note, the CTA and the legacy, AI-assisted, CloudRent Pro diagram.
- [x] `switch-home.css`: only the hero and migration rules from the /switch stylesheets, scoped under `.dec2026-home`, keeping the /switch breakpoints (760, 1200 and 1600 px). Inter comes from the site's existing `next/font`, with no Google Fonts import.

### Header (`src/Header/Component.client.tsx`)
- [x] On `/` only, while live: the desktop and mobile "Start $1 First Month" buttons become a yellow "Secure My Offer" button linking to the campaign URL. Login, search, phone and nav stay unchanged. Every other page keeps the current header.

### Assets (copied unchanged from cloudrent-pro `client/public`)
- [x] `public/images/campaigns/dec2026-switch/hero-background.webp` (197 KB) and `hero-laptop.webp` (183 KB).
- [x] `public/images/australian-made.png` (23 KB).
- [x] The diagram reuses the site's existing hexagon logo rather than adding the 344 KB SVG again.

### Links
- [x] Every promotional CTA uses the fixed link `https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch`, with no `appendUTMParams` and no visitor data.

### SEO (no change)
- [x] `page.tsx` metadata, canonical, `SoftwareSchema`, `HomepageFaqSchema`, the Builder.io branch, redirects and sitemap are unchanged.
- [x] Meta description: unchanged unless Ron says otherwise (it still ends with "Start your $1 first month today").
- [x] Heading order: one H1 (the campaign headline), then H2s. The migration H2 sits before the existing descriptive H2 sections. Product and industry copy stays.

### Analytics (report only, no change)
- Vercel Web Analytics is not enabled: no `@vercel/analytics` or speed-insights package, and no `/_vercel/insights` script on the live page.
- GTM `GTM-T74BM7NG` is still in `src/app/(frontend)/layout.tsx` and `(landing)/layout.tsx`. Clarity was removed on main (13567ea). No tags are added.

### Verification
- [x] Run `pnpm install` (the worktree has no node_modules), then `tsc --noEmit` and lint, with counts compared against main.
- [x] Push the branch to get the Vercel preview.
- [ ] Playwright screenshots of the preview at 1440, 1024, 768 and 390 px, saved to `tasks/dec2026-home-takeover/`.
- [ ] Check every CTA href, Login and nav, and that /features, /pricing and /demo are unchanged.
- [ ] Check layout shift (fixed hero height, laptop image dimensions) and the size and order of the image requests.
- [ ] Expiry: force the clock past the deadline and confirm the original hero and header button return.

### Out of scope
- `PublicChatWidget` still mentions $1 (site-wide, not home-page content).
- `/switch` itself, other pages, the analytics setup.

## Review
Screenshots dropped at Ron's request (2026-12-14). Ron reviews the Vercel preview and asks for adjustments. The unticked verification items are for that review.

- Typecheck: `npx tsc --noEmit` gives 0 errors, the same as main. tsc 5.7.3 really ran, with dependencies installed through pnpm 10, which the repo's engine field requires.
- Lint on the changed files: 0 errors. The 3 warnings are unused variables that already exist on main.
- Unit test `tests/int/dec2026-switch.int.spec.ts`: 4 of 4 passed (deadline instant, live up to and including the last second, prices and saving, fixed UTM link). It is pure, with no network or database.
- Not run: `next build` and the dev server, because both need the site's `.env`. The Vercel preview build is the build check.
- The CSS is generated by `tasks/dec2026-home-takeover/extract-switch-css.mjs` from the four /switch stylesheets, in cascade order. It keeps only the hero and migration rules, scoped under `.dec2026-home`.
- Caveat: if Builder.io content is ever published for `/`, page.tsx renders that instead of the hard-coded page, and the takeover with it (unchanged behaviour).
- Caveat: the migration diagram uses the website's `CloudRent-Hexagon.svg`, not the app's `CloudRent-logo-hex.svg`.

## Revision 2 (Ron, 2026-12-14)
- [x] The migration section now sits above the customer logos (9795783).
- [x] The revenue leak popup (60 s timer) and the AI visibility popup (exit intent) are off on `/` while the takeover is live. Other pages are unchanged, and both return on `/` when the campaign ends or the flag is turned off.

## Follow-up (not started)
- Turn one of the popups into a data migration popup. Ron to say which popup, when, and the copy and link.

## Revision 3 (Ron, 2026-12-14)
- [x] The site-wide header logo is now the /switch wordmark with the "Pro" badge (`public/images/CloudRent-logo.svg`, copied byte-for-byte from cloudrent-pro `client/public/assets/`), 32 px desktop and 26 px mobile, as on /switch. This is a permanent change, not tied to the campaign flag, in its own commit so it can ship on its own. The footer keeps the hexagon logo.
- Note: the wordmark SVG is 344 KB because it embeds a PNG. The hexagon it replaces in the header is 196 KB.

## Revision 4 (Ron, 2026-12-14)
- [x] Removed the phone number from the desktop top bar on every page. It stays on /contact and in the Organization structured data. "100% Australian Built & Owned" is kept.
- Ron asked for production. Production is Vercel's deploy from `main`. CC opened the PR, and the merge to `main` is Ron's.
