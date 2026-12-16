'use client'

import { useEffect, useState } from 'react'

import { CAMPAIGN_URL } from '@/campaigns/dec2026Switch'

import { getSwitchCampaignUrl } from './googleAnalytics'

/**
 * The Switch link for this visitor. The server and the first render use the fixed CAMPAIGN_URL; after
 * mounting, a visitor who arrived from a campaign gets that campaign's approved parameters instead.
 */
export function useSwitchCampaignUrl(): string {
  const [href, setHref] = useState(CAMPAIGN_URL)
  useEffect(() => {
    setHref(getSwitchCampaignUrl(CAMPAIGN_URL))
  }, [])
  return href
}
