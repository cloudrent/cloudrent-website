import Image from 'next/image'
import { ArrowRight } from 'lucide-react'

import {
  OFFER_ENDS_LABEL,
  OFFER_TERMS,
  ONBOARDING_LABEL,
  PERCENT_SAVING,
  PRIMARY_CTA,
  PROMO_PRICE,
  STANDARD_PRICE,
} from '@/campaigns/dec2026Switch'

import { SwitchCampaignLink } from './SwitchCampaignLink'

import './switch-home.css'

/**
 * Home page version of the https://app.cloudrent.me/switch hero. Same copy,
 * artwork and styles; the CTA links to the campaign page instead of scrolling
 * to a form.
 */
export function SwitchHomeHero() {
  return (
    <div className="dec2026-home">
      <section className="switch-hero" aria-labelledby="switch-home-title">
        <div className="switch-hero-image" aria-hidden="true" />
        <div className="switch-hero-content">
          <span className="offer-pill">EXCLUSIVE END-OF-YEAR OFFER</span>
          <h1 id="switch-home-title">
            Switch Smarter.
            <br />
            Save for Life.
          </h1>
          <p className="switch-subtitle">
            Move to CloudRent Pro and lock in a<br className="desktop-only" /> {PERCENT_SAVING}%
            lifetime saving.
          </p>
          <div className="price-row">
            <div>
              <strong>{PROMO_PRICE}</strong>
              <span>per user/month</span>
            </div>
            <i />
            <div className="regular-price">
              <span>Normally</span>
              <b>{STANDARD_PRICE}</b>
            </div>
          </div>
          <SwitchCampaignLink className="gold-button hero-cta">
            {PRIMARY_CTA} <ArrowRight size={22} aria-hidden="true" />
          </SwitchCampaignLink>
          <div className="hero-migration-reassurance">
            <strong>Worried about moving your data?</strong>
            <span>Our AI-assisted migration team helps you make the switch.</span>
          </div>
          <div className="hero-promo-footer">
            <p className="hero-terms">
              Secure your lifetime rate now. Switch in {ONBOARDING_LABEL}.
              <br />
              <small>
                {OFFER_TERMS.lifetimeCondition} {OFFER_TERMS.gst} Offer ends {OFFER_ENDS_LABEL}.
              </small>
            </p>
            <Image
              className="hero-australian-made"
              src="/images/australian-made.png"
              alt="Australian Made certified"
              width={144}
              height={136}
            />
          </div>
        </div>
        <div className="laptop-placeholder">
          <Image
            src="/images/campaigns/dec2026-switch/hero-laptop.webp"
            alt="CloudRent Pro running on a laptop"
            width={1594}
            height={987}
            sizes="(max-width: 760px) 90vw, 53vw"
            priority
          />
        </div>
      </section>
    </div>
  )
}

export default SwitchHomeHero
