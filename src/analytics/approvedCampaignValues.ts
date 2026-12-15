/**
 * The campaign values that may be reported to Google Analytics (G-YRDCN8VZB6), and nothing else.
 * Approved by Ron on 15 December 2026. Shared by app.cloudrent.me and www.cloudrent.me: the website
 * keeps a verbatim copy, checked by its parity test. Add a value here only after approval.
 *
 * Exact match only: a value that is not listed, in a different case, or with anything added is
 * dropped before any analytics request. utm_id is not listed, so it is always dropped until an
 * approved value exists. utm_term and utm_content are never kept.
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
});

/** True when the parameter and its value are both on the approved list, exactly. */
export function isApprovedCampaignValue(key: string, value: string): boolean {
  return Object.prototype.hasOwnProperty.call(APPROVED_CAMPAIGN_VALUES, key) && APPROVED_CAMPAIGN_VALUES[key].includes(value);
}
