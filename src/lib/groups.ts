import { type Pack, packs } from './catalog'

/** Home page choices. Every pack belongs to exactly one group, in download order. */
const groupList = [
  {
    id: 'zero',
    es: 'Zero',
    en: 'Zero',
    packs: ['zero', 'zero-extra', 'zero-memes', 'con-zero', 'zero-sin-contexto', 'la-quincena']
  },
  { id: 'manada', es: 'La manada', en: 'La manada', packs: ['la-manada', 'noah'] },
  { id: 'aleja', es: 'Aleja', en: 'Aleja', packs: ['modo-aleja', 'con-aleja'] },
  { id: 'santi', es: 'Santi', en: 'Santi', packs: ['santi-al-dia', 'modo-papa'] },
  { id: 'code', es: 'Apps y código', en: 'Apps & code', packs: ['modo-apps', 'modo-ci'] },
  { id: 'culto', es: 'El Culto', en: 'El Culto', packs: ['el-duo', 'el-consejo', 'memes-del-parche'] },
  { id: 'classic', es: 'Clásicos', en: 'Classics', packs: ['modo-santi', 'modo-dev'] }
] as const

export interface Group {
  id: string
  es: string
  en: string
  packs: Pack[]
  /** Retired packs only. The home page keeps this group collapsed. */
  retired: boolean
}

export const groups: Group[] = groupList.map(group => {
  const members = group.packs.map(id => {
    const pack = packs.find(item => item.id === id)
    if (!pack) throw new Error(`Missing pack ${id} in group ${group.id}`)
    return pack
  })
  return { ...group, packs: members, retired: members.every(pack => pack.deprecated) }
})

export const groupOf = (pack: Pack) => groups.find(group => group.packs.includes(pack))
export const groupFilter = (group: Group) => `group-${group.id}`

/**
 * Hand-picked reactions across active packs. The gallery keeps its usual order.
 * Retired packs never appear here.
 */
const pickList = [
  {
    id: 'chisme',
    emoji: '👀',
    es: 'Chisme',
    en: 'Gossip',
    stickers: [
      'que-chisme',
      'kloeh-conta-pues',
      'aleja-y-despues',
      'yo-viendo-el-chisme',
      'zero-palomitas',
      'zero-entre-nos',
      'zero-espia',
      'a-ver-conta',
      'zero-se-armo',
      'aleja-pasa-el-dato',
      'noah-no-me-digas',
      'aleja-lo-sabia',
      'se-tenia-que-decir',
      'yo-no-vi-nada',
      'zero-te-escucho'
    ]
  },
  {
    id: 'tired',
    emoji: '🪫',
    es: 'Sin pilas',
    en: 'Running on empty',
    stickers: [
      'lumen-sin-pilas',
      'aleja-no-puedo-mas',
      'aleja-cero-ganas',
      'aleja-otra-monster',
      'noah-que-pereza',
      'noah-cinco-minuticos',
      'zero-derretido',
      'zero-rendido',
      'zero-cargando',
      'zero-un-cafe',
      'otro-cafe',
      'necesito-refuerzos',
      'hoy-no-salgo',
      'dormir'
    ]
  },
  {
    id: 'love',
    emoji: '🤗',
    es: 'Cariño',
    en: 'Affection',
    stickers: [
      'zero-te-extrano',
      'zero-corazon',
      'noah-te-quiero',
      'manada-abrazo',
      'noah-para-vos',
      'noah-te-cuido',
      'noah-aqui-estoy',
      'between-aqui-estoy',
      'besitos',
      'te-amo',
      'vos-y-yo',
      'los-queremos',
      'mi-vida',
      'aleja-me-encanta'
    ]
  },
  {
    id: 'sarcasm',
    emoji: '🙄',
    es: 'Sarcasmo',
    en: 'Sarcasm',
    stickers: [
      'zero-te-juzgo',
      'zero-cuchillo',
      'zero-incendio',
      'zero-roll-safe',
      'zero-no-me-cuadra',
      'todo-bien',
      'aleja-aja',
      'aleja-obvio-reina',
      'emma-yo-no-fui',
      'pawl-eso-ya-estaba',
      'quincena-compras',
      'todo-bajo-control',
      'mucho-texto',
      'no-lo-se-rick'
    ]
  },
  {
    id: 'daily',
    emoji: '☕',
    es: 'Día a día',
    en: 'Everyday',
    stickers: [
      'santi-buen-dia',
      'noah-buen-dia',
      'santi-dale',
      'santi-gracias',
      'santi-entendido',
      'santi-de-acuerdo',
      'zero-listo',
      'santi-voy',
      'kloeh-ya-voy',
      'ya-vamos',
      'aleja-voy-tarde',
      'santi-ya-llegue',
      'aleja-ya-llegue',
      'zero-ya-vuelvo',
      'aleja-me-avisas',
      'a-que-hora',
      'santi-nos-vemos',
      'santi-buenas-noches'
    ]
  },
  {
    id: 'party',
    emoji: '🎉',
    es: 'Celebración',
    en: 'Celebration',
    stickers: [
      'zero-funciono',
      'zero-aplauso',
      'zero-con-toda',
      'quincena-pagaron',
      'quality-todo-en-verde',
      'astro-doctor-100',
      'aleja-por-fin',
      'noah-que-dicha',
      'lo-logre',
      'que-orgullo',
      'primeros-pasos',
      'ganamos',
      'felicidades',
      'salud',
      'fiesta'
    ]
  }
] as const

export interface ReactionPick {
  id: string
  emoji: string
  es: string
  en: string
  stickers: readonly string[]
}

export const picks: ReactionPick[] = pickList.map(pick => {
  for (const id of pick.stickers) {
    const pack = packs.find(item => item.stickers.some(sticker => sticker.id === id))
    if (!pack) throw new Error(`Missing sticker ${id} in ${pick.id}`)
    if (pack.deprecated) throw new Error(`Retired sticker ${id} in ${pick.id}`)
  }
  return pick
})

export const pickFilter = (pick: ReactionPick) => `pick-${pick.id}`
/** Gallery topics for a sticker: its group and every reaction pick that lists it. */
export function groupTopics(pack: Pack, id: string) {
  const group = groupOf(pack)
  if (!group) throw new Error(`Missing group for ${pack.id}`)
  return [groupFilter(group), ...picks.filter(pick => pick.stickers.includes(id)).map(pickFilter)]
}
export const stickerCount = (group: Group) => group.packs.reduce((total, pack) => total + pack.stickers.length, 0)
