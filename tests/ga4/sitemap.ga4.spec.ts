/**
 * Finds public sitemap pages that are missing from the analytics allowlist. Every page in the sitemap
 * must be measured (isTrackedPath) or deliberately left out (UNTRACKED_PUBLIC_PATHS). Allowlisted
 * paths no longer in the sitemap are reported, not failed. Reads the sitemap only, no browser.
 *
 *   pnpm exec playwright test --config=playwright.ga4.config.ts tests/ga4/sitemap.ga4.spec.ts
 *   SITEMAP_URL=https://<preview>/sitemap.xml ... to check another deployment
 */
import { expect, request, test } from '@playwright/test'

import { normalisePath } from '../../src/analytics/googleTagPolicy'
import { TRACKED_PATHS, UNTRACKED_PUBLIC_PATHS, isTrackedPath } from '../../src/analytics/wwwAnalyticsPolicy'

const SITEMAP_URL = process.env.SITEMAP_URL ?? 'https://www.cloudrent.me/sitemap.xml'

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim())

test('every public sitemap page is measured or deliberately left out', async () => {
  const api = await request.newContext()
  const index = await (await api.get(SITEMAP_URL)).text()
  const isIndex = index.includes('<sitemapindex')
  const children = isIndex ? locs(index) : [SITEMAP_URL]
  const pages = new Set<string>()
  for (const child of children) {
    const xml = isIndex ? await (await api.get(child)).text() : index
    for (const loc of locs(xml)) pages.add(new URL(loc).pathname)
  }
  expect(pages.size, 'sitemap pages found').toBeGreaterThan(20)

  const missing = [...pages].filter((p) => !isTrackedPath(p) && !UNTRACKED_PUBLIC_PATHS.includes(normalisePath(p))).sort()
  const normalised = new Set([...pages].map(normalisePath))
  const notInSitemap = TRACKED_PATHS.filter((p) => !normalised.has(p))
  console.log(
    `sitemap ${SITEMAP_URL}: ${pages.size} pages; measured ${[...pages].filter(isTrackedPath).length};` +
      ` deliberately unmeasured ${[...pages].filter((p) => UNTRACKED_PUBLIC_PATHS.includes(normalisePath(p))).length};` +
      ` allowlisted but not in the sitemap: ${notInSitemap.length ? notInSitemap.join(', ') : 'none'}`,
  )
  expect(missing, 'Sitemap pages missing from the analytics allowlist: add them to TRACKED_PATHS or UNTRACKED_PUBLIC_PATHS').toEqual([])
})
