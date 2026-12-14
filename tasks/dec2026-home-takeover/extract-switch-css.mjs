// Extracts the /switch hero and migration styles from cloudrent-pro into a
// home-page stylesheet scoped under .dec2026-home. One-off generator, kept for
// the record; the output is committed as src/components/campaigns/dec2026Switch/switch-home.css.
//
// Usage (from the website worktree):
//   node tasks/dec2026-home-takeover/extract-switch-css.mjs <cloudrent-pro>/client/src > src/components/campaigns/dec2026Switch/switch-home.css
import fs from 'node:fs'
import path from 'node:path'
import postcss from 'postcss'

const clientSrc = process.argv[2]
if (!clientSrc) throw new Error('Pass the cloudrent-pro client/src path')

// Cascade order matches the imports in SwitchCampaignPage.tsx.
const files = [
  'components/campaigns/campaign.css',
  'pages/auth/SwitchCampaignPage.css',
  'pages/auth/SwitchCampaignBranding.css',
  'pages/auth/SwitchCampaignPhase5.css',
]

const KEEP = [
  /^switch-hero/, /^offer-pill$/, /^switch-subtitle$/, /^price-row$/, /^regular-price$/,
  /^gold-button$/, /^hero-cta$/, /^hero-migration-reassurance$/, /^hero-promo-footer$/,
  /^hero-terms$/, /^hero-australian-made$/, /^laptop-placeholder$/, /^desktop-only$/,
  /^switch-migration/,
]
const ROOT = new Set(['switch-page', 'campaign-page'])
const SCOPE = '.dec2026-home'

const classesOf = (sel) => [...sel.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((m) => m[1])

function keepSelector(sel) {
  const classes = classesOf(sel)
  if (classes.some((c) => KEEP.some((re) => re.test(c)))) return true
  // `.switch-page h2`, `.switch-page *`: element rules under the page root.
  // The bare root rule itself is replaced by the hand-written root below.
  const nonRoot = classes.filter((c) => !ROOT.has(c))
  return nonRoot.length === 0 && classes.some((c) => ROOT.has(c)) && /\s/.test(sel.trim())
}

function scopeSelector(sel) {
  let s = sel.trim()
    .replace(/\.switch-page\.campaign-page/g, SCOPE)
    .replace(/\.campaign-page\.switch-page/g, SCOPE)
    .replace(/\.switch-page/g, SCOPE)
    .replace(/\.campaign-page/g, SCOPE)
  if (!s.startsWith(SCOPE)) s = `${SCOPE} ${s}`
  return s
}

const out = postcss.root()
for (const rel of files) {
  const css = fs.readFileSync(path.join(clientSrc, rel), 'utf8')
  const root = postcss.parse(css, { from: rel })
  root.walkAtRules('import', (r) => r.remove())
  // No kept rule animates; drop the source keyframes.
  root.walkAtRules(/keyframes$/, (r) => r.remove())
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes/.test(rule.parent.name)) return
    const kept = rule.selectors.filter(keepSelector)
    if (kept.length === 0) rule.remove()
    else rule.selectors = kept.map(scopeSelector)
  })
  root.walkAtRules((at) => {
    if (at.name === 'media' && (!at.nodes || at.nodes.length === 0)) at.remove()
  })
  root.walkComments((c) => c.remove())
  if (root.nodes.length) {
    out.append(postcss.comment({ text: ` from ${rel} ` }))
    out.append(root.nodes)
  }
}

const header = `/*
 * December 2026 Switch campaign: hero and migration styles for the home page.
 * Generated from cloudrent-pro /switch stylesheets by
 * tasks/dec2026-home-takeover/extract-switch-css.mjs, then scoped under .dec2026-home.
 * Temporary: delete with the campaign.
 */
${SCOPE}{--sw-purple:#881BA9;--sw-deep:#160e39;--sw-gold:#ffd629;--sw-ink:#0e1030;--cp-purple:#881ba9;--cp-gold:#f8c548;color:var(--sw-ink);font-family:var(--font-inter),Inter,Arial,sans-serif}
`
process.stdout.write(header + out.toString() + '\n')
