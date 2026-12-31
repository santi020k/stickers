import { characters } from './characters'

/** Lowercase letters and digits without accents, separated by single spaces. */
export function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()
}

/** Words added to the index by mood, so “no” and “sí” find the reactions that mean them. */
const moodWords: Record<string, string> = { no: 'no nope', yes: 'si yes ok' }

// Each emoji stands for any of its words. Words of up to two letters match whole words only.
const emojiGroups: [string, string[]][] = [
  ['😂🤣😆😹😅', ['risa', 'reír', 'jajaja', 'laugh', 'lol', 'funny', 'chiste']],
  ['❤♥💕💖💗💘😍🥰💞', ['amor', 'love', 'corazón', 'heart', 'quiero', 'cariño']],
  ['👍👌✅🆗', ['si', 'yes', 'ok', 'listo', 'dale', 'done', 'hecho']],
  ['👎❌🙅🚫', ['no', 'nope']],
  ['😢😭🥲😿', ['triste', 'llorar', 'sad', 'cry', 'pena']],
  ['😴💤🛌🌙', ['dormir', 'sueño', 'sleep', 'siesta', 'nap', 'noche', 'night']],
  ['🎉🥳🎊🏆', ['fiesta', 'party', 'celebra', 'felicidades', 'premio', 'ganar']],
  ['☕', ['café', 'coffee']],
  ['🍕🍔🌮🍽😋🥟🍟', ['comida', 'food', 'hambre', 'hungry', 'empanada', 'snack']],
  ['🐶🐕🐾🦮', ['perro', 'dog', 'mascota', 'pet']],
  ['🦦🦡', ['hurón', 'ferret']],
  ['🙏', ['gracias', 'thank', 'porfa', 'please', 'perdón', 'sorry']],
  ['😡😠🤬', ['rabia', 'enojo', 'angry', 'mad']],
  ['🤔', ['pensar', 'think', 'duda']],
  ['👋', ['hola', 'hello', 'chao', 'bye', 'adiós']],
  ['💻🐛⌨', ['código', 'code', 'dev', 'bug', 'laptop', 'program']],
  ['😱😮😲😳', ['sorpresa', 'surprise', 'shock', 'asombro']],
  ['😘💋', ['beso', 'kiss']],
  ['🤫🍿👀', ['chisme', 'gossip', 'secret', 'susurro', 'whisper']],
  ['💪', ['fuerza', 'strong', 'podés', 'ánimo']],
  ['😎', ['gafas', 'sunglasses', 'cool', 'chill']],
  ['👶🍼', ['bebé', 'baby']],
  ['🥱🙄', ['pereza', 'aburrido', 'bored', 'lazy']],
  ['⏰⌛⏳', ['tarde', 'late', 'espera', 'wait', 'minuto']]
]
const emoji = /\p{Extended_Pictographic}/gu

interface Group {
  words: string[]
  /** Emoji words also match the start of longer words, such as “laugh” in “laughing”. */
  loose: boolean
  /** A character's name, which may come from who is in the sticker. */
  character?: string
}

interface Query {
  text: string
  groups: Group[]
}

interface Entry {
  fields: string[]
  captions: string[]
  cast: string[]
}

const names = new Map(characters.map(character => [normalize(character.name), character.id]))

/**
 * Parses a search. Pack names of several words that contain a character, such as “Con Aleja”,
 * keep the name as text, so “Con Aleja” still means the pack.
 */
export function parseQuery(raw: string, packs: string[]): Query {
  const text = normalize(raw)
  const terms = text ? text.split(' ') : []
  const phrases = packs.map(normalize).filter(name => name.includes(' ') && ` ${text} `.includes(` ${name} `))
  const groups: Group[] = terms.map(term => {
    const character = names.get(term)
    const literal = phrases.some(name => ` ${name} `.includes(` ${term} `))
    return { words: [term], loose: false, ...(character && !literal ? { character } : {}) }
  })
  for (const symbol of new Set(raw.match(emoji) ?? [])) {
    // An unknown emoji matches nothing instead of being ignored.
    const words = emojiGroups.find(([set]) => set.includes(symbol))?.[1].map(normalize) ?? []
    groups.push({ words, loose: true })
  }
  return { text, groups }
}

function hit(field: string, group: Group) {
  const padded = ` ${field} `
  return group.words.some(word => {
    if (word.length <= 2 || word === 'yes') return padded.includes(` ${word} `)
    return group.loose ? padded.includes(` ${word}`) : field.includes(word)
  })
}

const inField = (fields: string[], groups: Group[]) =>
  !groups.length || fields.some(field => groups.every(group => hit(field, group)))

/**
 * Returns the rank of a sticker for the query, lower first, or `undefined` when it does not match.
 * Every term must appear within one field, so “con” in a prompt does not turn a solo sticker into
 * “Con Aleja”. A character's name may instead match who is in the sticker, so “Zero voice note”
 * finds Zero's reply to a voice note.
 */
export function rank(entry: Entry, query: Query): number | undefined {
  const { groups, text } = query
  if (!groups.length) return 4
  // A name in the project title (Santi020k) does not identify who is pictured.
  if (groups.some(group => group.character && !entry.cast.includes(group.character))) return
  const terms = groups.filter(group => !group.character)
  const fields = terms.some(term => term.loose) ? entry.fields.slice(0, 1) : entry.fields
  if (!inField(fields, terms)) return
  if (text && entry.captions.includes(text)) return 0
  if (text && entry.captions.some(caption => caption.startsWith(`${text} `))) return 1
  if (entry.captions.some(caption => groups.every(group => hit(caption, group)))) return 2
  return inField(entry.fields.slice(0, 1), terms) ? 3 : 4
}

/** Builds a search entry from a gallery tile. */
export function entryOf(card: HTMLElement): Entry {
  const { project, pack, keywords, conversation = '', caption = '', alt = '', mood = '', cast = '' } = card.dataset
  const text = [caption, alt, pack, project, keywords, moodWords[mood]].join(' ')
  return {
    fields: [text, conversation].map(normalize),
    captions: [caption, alt].map(normalize),
    cast: cast.split(' ').filter(Boolean)
  }
}
