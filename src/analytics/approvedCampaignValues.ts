/**
 * The campaign values the marketing website may report to Google Analytics, and nothing else.
 * Approved by Ron on 15 December 2026 (tasks/www-ga4-restore.md). To add a value, add it here
 * after approval; tests/int/ga4-policy.int.spec.ts checks the list.
 *
 * Exact match only: a value that is not listed, in a different case, or with anything added is
 * dropped before any analytics request and before the Switch link carries it. utm_id is not listed,
 * so it is always dropped until an approved value exists. utm_term and utm_content were never kept.
 */
export const APPROVED_CAMPAIGN_VALUES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  utm_source: Object.freeze([
    'website',
    'brevo',
    'linkedin',
    'facebook',
    'instagram',
    'google',
    'youtube',
    'chatgpt.com',
  ]),
  utm_medium: Object.freeze(['referral', 'email', 'social', 'organic', 'paid_social', 'cpc']),
  utm_campaign: Object.freeze(['dec2026_switch']),
})

/** True when the parameter and its value are both on the approved list, exactly. */
export function isApprovedCampaignValue(key: string, value: string): boolean {
  return Object.prototype.hasOwnProperty.call(APPROVED_CAMPAIGN_VALUES, key) && APPROVED_CAMPAIGN_VALUES[key].includes(value)
}

/**
 * The search string with only approved campaign parameters carrying approved values, the first
 * approved value of each, in the order they came. '' when none remain.
 */
export function approvedCampaignSearch(search: string): string {
  const kept = new URLSearchParams()
  for (const [key, value] of new URLSearchParams(search)) {
    if (!kept.has(key) && isApprovedCampaignValue(key, value)) kept.append(key, value)
  }
  const out = kept.toString()
  return out ? `?${out}` : ''
}
