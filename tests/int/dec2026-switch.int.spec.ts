import { describe, expect, it } from 'vitest'

import {
  CAMPAIGN_URL,
  OFFER_ENDS_AT_MS,
  PERCENT_SAVING,
  PROMO_PRICE,
  STANDARD_PRICE,
  isHomeTakeoverLive,
} from '@/campaigns/dec2026Switch'

describe('dec2026 Switch home page takeover', () => {
  it('ends at 11:59:59 pm Brisbane time on 31 December 2026', () => {
    expect(new Date(OFFER_ENDS_AT_MS).toISOString()).toBe('2026-12-31T13:59:59.000Z')
  })

  it('is live up to and including the last second, and off after it', () => {
    expect(isHomeTakeoverLive(Date.parse('2026-12-14T09:00:00+10:00'))).toBe(true)
    expect(isHomeTakeoverLive(OFFER_ENDS_AT_MS)).toBe(true)
    expect(isHomeTakeoverLive(OFFER_ENDS_AT_MS + 1)).toBe(false)
    expect(isHomeTakeoverLive(Date.parse('2027-01-01T00:00:00+10:00'))).toBe(false)
  })

  it('shows the approved offer values', () => {
    expect(PROMO_PRICE).toBe('$85')
    expect(STANDARD_PRICE).toBe('$129')
    expect(PERCENT_SAVING).toBe(34)
  })

  it('links to /switch with fixed UTM values only', () => {
    const url = new URL(CAMPAIGN_URL)
    expect(url.origin + url.pathname).toBe('https://app.cloudrent.me/switch')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      utm_source: 'website',
      utm_medium: 'referral',
      utm_campaign: 'dec2026_switch',
    })
  })
})
