/**
 * Serves the analytics runtime (src/analytics) on the hostnames it decides by, in a small page that
 * does what the GoogleAnalytics component does: startAnalytics, then trackRoute on the first render
 * and after each client-side navigation (pushState). Nothing reaches the real hosts.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { BrowserContext, Page } from '@playwright/test'
import ts from 'typescript'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const WWW = 'https://www.cloudrent.me'
export const PREVIEW = 'https://cloudrent-website-ga4test-cloud-rent.vercel.app'
export const OTHER = 'https://marketing.cloudrent.test'

/** A module from src/analytics, transpiled to plain JavaScript with its imports pointed back here. */
function moduleSource(name: string): string {
  const file = path.join(ROOT, 'src/analytics', `${name}.ts`)
  const out = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText
  return out.replace(/from '\.\/([A-Za-z]+)'/g, "from '/__ga4/$1'")
}

function harness(pathname: string): string {
  return `<!doctype html><html><head><title>Harness ${pathname}</title></head><body>
<a id="switch">Switch</a>
<script type="module">
import * as ga from '/__ga4/googleAnalytics';
window.__ga = ga;
window.__nav = (url, title) => {
  history.pushState(null, '', url);
  document.title = title || ('Harness ' + url);
  ga.trackRoute(new URL(url, location.href).pathname);
};
ga.startAnalytics();
ga.trackRoute(location.pathname);
ga.trackRoute(location.pathname); // React strict mode runs effects twice in development
window.__ready = true;
</script></body></html>`
}

export async function serveSite(context: BrowserContext): Promise<void> {
  for (const origin of [WWW, PREVIEW, OTHER]) {
    await context.route(`${origin}/**`, async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname.startsWith('/__ga4/')) {
        const name = url.pathname.slice('/__ga4/'.length)
        if (!['approvedCampaignValues', 'googleAnalytics', 'googleTagPolicy', 'wwwAnalyticsPolicy'].includes(name)) return route.fulfill({ status: 404 })
        return route.fulfill({ contentType: 'text/javascript', body: moduleSource(name) })
      }
      return route.fulfill({ contentType: 'text/html', body: harness(url.pathname) })
    })
  }
}

export async function open(page: Page, url: string, referer?: string): Promise<void> {
  await page.goto(url, referer ? { referer } : undefined)
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true)
}

