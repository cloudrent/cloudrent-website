/**
 * Serves a production-mode build of the app (client/ vite build) as app.cloudrent.me, like nginx
 * (SPA fallback to index.html, try.html for /try). The app's API and Supabase are aborted and
 * reCAPTCHA is answered with a stub, so nothing reaches CloudRent or Google from the app itself.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import type { BrowserContext } from '@playwright/test'

const APP = 'https://app.cloudrent.me'

const TYPES: Record<string, string> = {
  '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.ico': 'image/x-icon',
}

export async function serveApp(context: BrowserContext, dist: string): Promise<void> {
  await context.route(`${APP}/**`, async (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname)
    let file = path.join(dist, p)
    if (!file.startsWith(path.resolve(dist) + path.sep) || !existsSync(file) || statSync(file).isDirectory()) {
      file = path.join(dist, p === '/try' || p === '/try-us' ? 'try.html' : 'index.html')
    }
    await route.fulfill({ contentType: TYPES[path.extname(file)] ?? 'application/octet-stream', body: readFileSync(file) })
  })
  await context.route(/^https:\/\/(api|dev-api)\.cloudrent\.me\//, (route) => route.abort('blockedbyclient'))
  await context.route(/^https:\/\/[^/]+\.supabase\.co\//, (route) => route.abort('blockedbyclient'))
  await context.route(/^https:\/\/www\.google\.com\/recaptcha\//, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: 'window.grecaptcha={ready:function(cb){cb()},execute:function(){return Promise.resolve("STUB")},render:function(){return 0}};',
    }),
  )
  await context.route(/^https:\/\/www\.gstatic\.com\/recaptcha\//, (route) => route.abort('blockedbyclient'))
}

