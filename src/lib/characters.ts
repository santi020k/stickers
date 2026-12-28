import type { Locale } from './catalog'

export const characters = [
  { id: 'zero', name: 'Zero', packs: ['zero', 'zero-extra', 'zero-memes', 'con-zero'] },
  { id: 'aleja', name: 'Aleja', packs: ['modo-aleja', 'con-aleja'] },
  { id: 'santi', name: 'Santi', packs: ['santi-al-dia', 'con-aleja', 'con-zero', 'modo-papa'] },
  { id: 'noah', name: 'Noah', packs: ['noah'] },
  { id: 'emma', name: 'Emma', cover: ['emma-yo-no-fui', 'emma-dijeron-comida'], packs: [] },
  { id: 'kloeh', name: 'Kloeh', cover: ['kloeh-porfa', 'kloeh-ya-voy'], packs: [] }
]
export type Character = (typeof characters)[number]
export function characterPath(lang: Locale, character: Character) {
  return `${lang === 'es' ? '/' : '/en/'}characters/${character.id}/`
}
export function appearsIn(character: Character, pack: string, id: string) {
  if (pack === 'la-manada') {
    return (
      ['emma', 'kloeh', 'noah'].includes(character.id) &&
      (id.startsWith('manada-') || id.startsWith(`${character.id}-`))
    )
  }
  return character.packs.some(group => group === pack)
}
