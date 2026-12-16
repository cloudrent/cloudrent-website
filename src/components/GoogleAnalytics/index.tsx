'use client'

import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

import { startAnalytics, trackRoute } from '@/analytics/googleAnalytics'

/** NEXT_PUBLIC_GA4_MODE (live, dryrun, off) applies only outside a production build: local testing. */
export const GA4_MODE_OVERRIDE =
  process.env.NODE_ENV !== 'production' ? process.env.NEXT_PUBLIC_GA4_MODE : undefined

/**
 * GA4 for the public marketing pages. Rendered only by the (frontend) and (landing) layouts, and not
 * in draft mode. One page view per page visit, including client-side navigation; the rules are in
 * src/analytics.
 */
export function GoogleAnalytics() {
  const pathname = usePathname()

  useEffect(() => {
    startAnalytics({ override: GA4_MODE_OVERRIDE })
    trackRoute(pathname)
  }, [pathname])

  return null
}
