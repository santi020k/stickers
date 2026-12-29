import type { APIRoute } from 'astro'
import { home, type Locale } from '../../lib/catalog'
import { copy } from '../../lib/copy'

export function getStaticPaths() {
  return ['es', 'en'].map(lang => ({ params: { locale: lang === 'es' ? undefined : lang }, props: { lang } }))
}

export const GET: APIRoute<{ lang: Locale }> = ({ props: { lang } }) => {
  const manifest = {
    id: '/',
    name: 'Stickers by Santi020k',
    short_name: 'Stickers',
    description: copy[lang].description,
    lang,
    start_url: home(lang),
    scope: '/',
    display: 'standalone',
    background_color: '#faf9f6',
    theme_color: '#faf9f6',
    icons: [192, 512].map(size => ({
      src: `/icons/${size}.png`,
      type: 'image/png',
      sizes: `${size}x${size}`,
      purpose: 'any maskable'
    }))
  }
  return new Response(JSON.stringify(manifest), { headers: { 'Content-Type': 'application/manifest+json' } })
}
