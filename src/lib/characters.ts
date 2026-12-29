import type { Locale } from './catalog'

export interface Character {
  id: string
  name: string
  packs: string[]
  /** Pack covers for characters without a pack of their own. */
  cover?: string[]
  /** Stickers in the listed packs that the character does not appear in. */
  exclude?: string[]
}

export const characters: Character[] = [
  {
    id: 'zero',
    name: 'Zero',
    packs: ['zero', 'zero-extra', 'zero-memes', 'con-zero', 'zero-sin-contexto', 'la-quincena']
  },
  { id: 'aleja', name: 'Aleja', packs: ['modo-aleja', 'con-aleja'] },
  {
    id: 'santi',
    name: 'Santi',
    packs: ['santi-al-dia', 'con-aleja', 'con-zero', 'modo-papa'],
    // Aleja alone, and Aleja with the baby.
    exclude: ['besitos', 'se-durmio']
  },
  { id: 'noah', name: 'Noah', packs: ['noah'] },
  { id: 'emma', name: 'Emma', cover: ['emma-yo-no-fui', 'emma-dijeron-comida'], packs: [] },
  { id: 'kloeh', name: 'Kloeh', cover: ['kloeh-porfa', 'kloeh-ya-voy'], packs: [] }
]
export function characterPath(lang: Locale, character: Character) {
  return `${lang === 'es' ? '/' : '/en/'}characters/${character.id}/`
}
export function appearsIn(character: Character, pack: string, id: string) {
  if (character.exclude?.includes(id)) return false
  if (pack === 'la-manada') {
    return (
      ['emma', 'kloeh', 'noah'].includes(character.id) &&
      (id.startsWith('manada-') || id.startsWith(`${character.id}-`))
    )
  }
  return character.packs.includes(pack)
}
/** IDs of every character in a sticker, for search and related reactions. */
export function castOf(pack: string, id: string) {
  return characters.filter(character => appearsIn(character, pack, id)).map(character => character.id)
}
