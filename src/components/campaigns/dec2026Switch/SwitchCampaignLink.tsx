'use client'

import React from 'react'

import { useSwitchCampaignUrl } from '@/analytics/useSwitchCampaignUrl'

/** A link to /switch that keeps the visitor's approved campaign parameters (useSwitchCampaignUrl). */
export function SwitchCampaignLink({ className, children }: { className?: string; children: React.ReactNode }) {
  const href = useSwitchCampaignUrl()
  return (
    <a className={className} href={href}>
      {children}
    </a>
  )
}
