import { defineAuditConfig } from '@santi020k/og/audit/config'
import { standardAuditRules } from '@santi020k/og/audit/rules'
import manifest from './public/og/manifest.json' with { type: 'json' }
import { siteUrl } from './scripts/site-url.mjs'
import { home, packs, route } from './src/lib/catalog.ts'

import { characterPath, characters } from './src/lib/characters.ts'

// Audit every card against the complete catalog, including pages omitted by a broken build.
// Both home pages share the original card, and each pack page has its own.
const routes = Object.fromEntries(
  ['es', 'en'].flatMap(lang => [
    [home(lang), { ...manifest.routes['/'], pathname: home(lang) }],
    ...packs.map(pack => [route(lang, pack), manifest.routes[route(lang, pack)]]),
    ...characters.map(person => [characterPath(lang, person), manifest.routes[characterPath(lang, person)]]),
    ...packs.flatMap(pack =>
      pack.stickers.map(sticker => {
        const pathname = `${home(lang)}s/${sticker.id}/`
        const output = `social/${sticker.id}.jpg`
        return [
          pathname,
          {
            pathname,
            alt: sticker[lang],
            schemaTypes: ['WebPage'],
            images: [{ format: 'jpg', height: 630, width: 1200, output, primary: true, url: `/${output}` }]
          }
        ]
      })
    )
  ])
)

export default defineAuditConfig({
  directory: 'dist',
  manifest: { ...manifest, routes },
  siteUrl,
  ...standardAuditRules({
    alternates: { requireXDefault: true },
    sitemap: { reportOrphans: true }
  })
})
