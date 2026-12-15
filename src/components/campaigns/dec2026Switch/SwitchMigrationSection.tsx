import Image from 'next/image'
import { ArrowRight, Database, FileText, History, Package, Sparkles, Tags, Users } from 'lucide-react'

import { SwitchCampaignLink } from './SwitchCampaignLink'

import './switch-home.css'

const migrationCategories = [
  { icon: Users, name: 'Customer records' },
  { icon: Package, name: 'Equipment and inventory' },
  { icon: History, name: 'Rental history' },
  { icon: Tags, name: 'Pricing and product information' },
  { icon: FileText, name: 'Existing rental agreements' },
]

/** Home page version of the /switch data migration section. */
export function SwitchMigrationSection() {
  return (
    <div className="dec2026-home">
      <section className="switch-migration-feature" aria-labelledby="switch-migration-title">
        <div className="switch-migration-copy">
          <span className="switch-migration-eyebrow">A clearer path to switching</span>
          <h2 id="switch-migration-title">
            Your legacy software shouldn&apos;t hold your business hostage.
          </h2>
          <p className="switch-migration-lead">
            Moving to modern rental software no longer needs to mean rebuilding your business from
            scratch.
          </p>
          <h3>Migration assessment may include</h3>
          <ul className="switch-migration-categories">
            {migrationCategories.map(({ icon: Icon, name }) => (
              <li key={name}>
                <Icon aria-hidden="true" />
                <span>{name}</span>
              </li>
            ))}
          </ul>
          <p className="switch-migration-scope">
            Migration scope depends on your source system and the data available for review.
          </p>
          <SwitchCampaignLink className="gold-button switch-migration-cta">
            Talk to us about your data migration <ArrowRight size={20} aria-hidden="true" />
          </SwitchCampaignLink>
        </div>
        <div
          className="switch-migration-visual"
          role="img"
          aria-label="Legacy rental software moves through an AI-assisted migration review into CloudRent Pro"
        >
          <div className="switch-migration-node">
            <Database />
            <b>
              Legacy rental
              <br />
              software
            </b>
          </div>
          <ArrowRight className="switch-migration-arrow" aria-hidden="true" />
          <div className="switch-migration-node switch-migration-node-ai">
            <Sparkles />
            <b>
              AI-assisted
              <br />
              migration
            </b>
          </div>
          <ArrowRight className="switch-migration-arrow" aria-hidden="true" />
          <div className="switch-migration-node switch-migration-node-brand">
            <Image src="/images/CloudRent-Hexagon.svg" alt="" width={64} height={64} unoptimized />
            <b>CloudRent Pro</b>
          </div>
        </div>
      </section>
    </div>
  )
}

export default SwitchMigrationSection
