import packs from '../data/packs.json' with { type: 'json' }

export type Locale = 'en' | 'es'
export type Pack = (typeof packs)[number]
export type Sticker = Pack['stickers'][number]
export { packs }

export const all = packs.flatMap(pack => pack.stickers)
export const home = (lang: Locale) => (lang === 'es' ? '/' : '/en/')
export const route = (lang: Locale, pack?: Pack) => home(lang) + (pack ? `packs/${pack.id}/` : '')
export const packUrl = (pack: Pack) => `/downloads/${pack.id}.wastickers`
export const imageUrl = (id: string) => `/stickers/${id}.webp`

export function gallery(pack?: Pack) {
  if (pack) return pack.stickers
  // Lead with a mix of characters and reactions, keeping the download order intact.
  const featured = [
    'quiubo',
    'aleja-holaaa',
    'lumen-ya-se',
    'noah-buen-dia',
    'vos-y-yo',
    'astro-doctor-a-ver',
    'somos-dos',
    'zero-te-escucho',
    'manada-llegamos',
    'tengo-otra-idea',
    'a-produccion',
    'roadscore-vamonos',
    'pawl-eso-ya-estaba',
    'yo-viendo-el-chisme',
    'aleja-aja',
    'kloeh-porfa',
    'te-lo-dije',
    'postlens-borra-esa',
    'noah-para-vos',
    'dormir',
    'quality-dale-merge',
    'fiesta',
    'zero-no-aparece',
    'emma-yo-no-fui',
    'invoco-al-consejo',
    'between-aqui-estoy',
    'noah-te-quiero'
  ]
  const rank = (s: Sticker) => (featured.includes(s.id) ? featured.indexOf(s.id) : featured.length)
  return all.toSorted((a, b) => rank(a) - rank(b))
}
