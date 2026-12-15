/**
 * December 2026 "Switch Smarter. Save for Life." home page takeover.
 *
 * Offer values mirror cloudrent-pro shared/campaigns/dec2026Switch.ts, which
 * drives https://app.cloudrent.me/switch. Keep the two in step.
 *
 * To end the takeover early, set HOME_TAKEOVER_ENABLED to false. The original
 * home page hero (components/HeroSection) is untouched and returns as-is.
 * After OFFER_ENDS_AT the takeover switches itself off.
 */

export const HOME_TAKEOVER_ENABLED = true

/** 11:59 pm Brisbane time (AEST, no daylight saving) on 31 December 2026. */
export const OFFER_ENDS_AT = '2026-12-31T23:59:59+10:00'
export const OFFER_ENDS_AT_MS = Date.parse(OFFER_ENDS_AT)
export const OFFER_ENDS_LABEL = '11:59 pm AEST (Brisbane time), 31 December 2026'
export const ONBOARDING_LABEL = 'January 2027'

/** Per user per month, in cents, AUD, excluding GST. */
export const PRICES = Object.freeze({ standardCents: 12900, promoCents: 8500 })
export const PERCENT_SAVING = Math.round(
  ((PRICES.standardCents - PRICES.promoCents) / PRICES.standardCents) * 100,
)
export const PROMO_PRICE = `$${PRICES.promoCents / 100}`
export const STANDARD_PRICE = `$${PRICES.standardCents / 100}`

export const PRIMARY_CTA = 'Secure my lifetime pricing'
export const HEADER_CTA = 'Secure My Offer'

export const OFFER_TERMS = Object.freeze({
  lifetimeCondition:
    'Lifetime pricing applies while your subscription remains continuously active.',
  gst: 'All prices are in Australian dollars and exclude GST.',
})

/**
 * Fixed attribution values, the default Switch link. Never append visitor data to this link. A visitor
 * who arrived from a campaign gets its approved UTM parameters instead (src/analytics, useSwitchCampaignUrl).
 */
export const CAMPAIGN_URL =
  'https://app.cloudrent.me/switch?utm_source=website&utm_medium=referral&utm_campaign=dec2026_switch'

export function isHomeTakeoverLive(now: number = Date.now()): boolean {
  return HOME_TAKEOVER_ENABLED && now <= OFFER_ENDS_AT_MS
}
