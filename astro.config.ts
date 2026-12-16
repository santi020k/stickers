import { readFile, writeFile } from 'node:fs/promises'
import sitemap from '@astrojs/sitemap'
import { defineConfig, envField } from 'astro/config'
import { siteUrl } from './scripts/site-url.mjs'

export default defineConfig({
  site: siteUrl,
  env: {
    schema: {
      SITE_URL: envField.string({ context: 'server', access: 'public', optional: true, url: true }),
      PUBLIC_SITE_URL: envField.string({ context: 'client', access: 'public', optional: true, url: true }),
      PUBLIC_CLOUDFLARE_WEB_ANALYTICS_ID: envField.string({ context: 'client', access: 'public', optional: true })
    }
  },
  devToolbar: { enabled: false },
  integrations: [
    sitemap({ i18n: { defaultLocale: 'es', locales: { es: 'es', en: 'en' } } }),
    {
      name: 'cloudflare-headers',
      hooks: {
        'astro:build:done': async ({ dir }) => {
          // Keep the default policy local unless this build includes the optional beacon.
          const html = await readFile(new URL('index.html', dir), 'utf8')
          if (!html.includes('data-cf-beacon=')) return
          const headers = new URL('_headers', dir)
          const content = await readFile(headers, 'utf8')
          const policy = "script-src 'self' 'unsafe-inline'"
          await writeFile(
            headers,
            content.replace(
              policy,
              `${policy} https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com`
            )
          )
        }
      }
    }
  ]
})
