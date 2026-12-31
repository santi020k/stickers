import packs from '../data/packs.json' with { type: 'json' }

export type Locale = 'en' | 'es'
export type Pack = (typeof packs)[number]
export type Sticker = Pack['stickers'][number]
export { packs }

export const all = packs.flatMap(pack => pack.stickers)
export const home = (lang: Locale) => (lang === 'es' ? '/' : '/en/')
export const route = (lang: Locale, pack?: Pack) => home(lang) + (pack ? `packs/${pack.id}/` : '')
export const packUrl = (pack: Pack) => `/downloads/${pack.id}.wastickers`
/** The exact file from the pack, for previews and downloads. */
export const imageUrl = (id: string) => `/stickers/${id}.webp`
/** Small copies for the gallery grid. The build makes them from the pack without changing it. */
export const thumbnailSizes = [192, 384] as const
export const thumbnails = (id: string) => thumbnailSizes.map(size => `/thumbs/${size}/${id}.webp ${size}w`).join(', ')

export function gallery(pack?: Pack) {
  if (pack) return pack.stickers
  // Lead with a mix of characters and reactions, keeping the download order intact.
  const featured = [
    'santi-que-mas-pues',
    'aleja-holaaa',
    'lumen-ya-se',
    'noah-buen-dia',
    'vos-y-yo',
    'astro-doctor-a-ver',
    'somos-dos',
    'zero-te-escucho',
    'manada-llegamos',
    'tengo-otra-idea',
    'santi-dale',
    'roadscore-vamonos',
    'pawl-eso-ya-estaba',
    'yo-viendo-el-chisme',
    'aleja-aja',
    'kloeh-porfa',
    'aleja-obvio-reina',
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
