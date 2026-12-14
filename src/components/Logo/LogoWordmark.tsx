import clsx from 'clsx'
import React from 'react'

interface Props {
  className?: string
}

/**
 * Horizontal CloudRent wordmark with the "Pro" badge, as used in the
 * https://app.cloudrent.me/switch header. White artwork, for dark backgrounds.
 */
export const LogoWordmark = ({ className }: Props) => {
  return (
    <span className={clsx('flex items-center gap-2', className)}>
      <img
        alt="CloudRent Pro"
        width={210}
        height={32}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        className="block h-[26px] w-auto max-w-[175px] lg:h-8 lg:max-w-[210px]"
        src="/images/CloudRent-logo.svg"
      />
      <span
        aria-hidden="true"
        className="-ml-[34px] self-center rounded-md px-1.5 pb-[3px] pt-1 text-[9px] font-extrabold leading-none tracking-[0.02em] text-white"
        style={{ backgroundColor: '#881ba9' }}
      >
        Pro
      </span>
    </span>
  )
}
