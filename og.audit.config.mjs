import { defineAuditConfig } from '@santi020k/og/audit/config'
import { standardAuditRules } from '@santi020k/og/audit/rules'
import manifest from './public/og/manifest.json' with { type: 'json' }
import { siteUrl } from './scripts/site-url.mjs'
import { packs, route } from './src/lib/catalog.ts'

// Audit the shared card against the complete catalog, including pages omitted by a broken build.
const paths = ['es', 'en'].flatMap(lang => [undefined, ...packs].map(pack => route(lang, pack)))
const routes = Object.fromEntries(paths.map(pathname => [pathname, { ...manifest.routes['/'], pathname }]))

export default defineAuditConfig({
  directory: 'dist',
  manifest: { ...manifest, routes },
  siteUrl,
  ...standardAuditRules({
    alternates: { requireXDefault: true },
    sitemap: { reportOrphans: true }
  })
})
