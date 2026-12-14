'use client'

import { useEffect, useState } from 'react'

import { OFFER_ENDS_AT_MS, isHomeTakeoverLive } from '@/campaigns/dec2026Switch'

/** setTimeout cannot wait longer than this (about 24.8 days). */
const MAX_TIMEOUT_MS = 2_147_483_647

/**
 * Whether the December 2026 home page takeover is showing.
 *
 * `initialLive` comes from the server render so hydration always matches the
 * HTML. Pages are cached (ISR), so the browser re-checks the clock on mount and
 * again at the deadline: expired pricing is never left on screen.
 */
export function useHomeTakeoverLive(initialLive: boolean): boolean {
  const [live, setLive] = useState(initialLive)

  useEffect(() => {
    if (!isHomeTakeoverLive()) {
      setLive(false)
      return
    }
    setLive(true)
    const msLeft = OFFER_ENDS_AT_MS - Date.now() + 1000
    if (msLeft > MAX_TIMEOUT_MS) return
    const timer = window.setTimeout(() => setLive(isHomeTakeoverLive()), msLeft)
    return () => window.clearTimeout(timer)
  }, [])

  return live
}
