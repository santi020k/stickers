import { loadEnv } from 'vite'

// The standalone OG audit and Astro must agree even when settings come from .env.
const env = loadEnv(process.env.NODE_ENV || 'production', process.cwd(), ['SITE_URL', 'PUBLIC_SITE_URL'])
const site = new URL(env.SITE_URL || env.PUBLIC_SITE_URL || 'https://stickers.santi020k.com')
if (!['http:', 'https:'].includes(site.protocol) || site.href !== `${site.origin}/`) {
  throw new Error('Use an HTTP or HTTPS origin without credentials, a path, query or fragment for the site URL.')
}
export const siteUrl = site.origin
