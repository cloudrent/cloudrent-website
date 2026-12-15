import { defineConfig, devices } from '@playwright/test'

/**
 * GA4 network tests (tests/ga4). No web server and no database: the runtime test serves the
 * analytics modules itself, and the preview test reads a Vercel preview. Every request to the GA4
 * collection endpoints is recorded and aborted, so no test hit reaches the production property.
 *
 *   pnpm exec playwright test --config=playwright.ga4.config.ts tests/ga4/runtime.ga4.spec.ts
 *   PREVIEW_URL=https://... VERCEL_AUTOMATION_BYPASS_SECRET=... pnpm exec playwright test --config=playwright.ga4.config.ts tests/ga4/preview.ga4.spec.ts
 */
export default defineConfig({
  testDir: './tests/ga4',
  testMatch: /.*\.ga4\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 90_000,
  use: { ...devices['Desktop Chrome'], trace: 'off' },
})
