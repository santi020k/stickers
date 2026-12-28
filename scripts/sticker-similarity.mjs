// Advisory duplicate finder for sticker captions. Pure, deterministic and offline.
// It compares every pair of stickers and reports the first rule that matches:
// identical captions, a shared curated intent, or a conservative near match.

const LANGUAGES = [
  ['es', 'Spanish'],
  ['en', 'English']
]

// Words ignored by the near-match rule. Keep this list short: every entry can hide a difference.
const FILLER = new Set([
  'a',
  'al',
  'an',
  'and',
  'de',
  'del',
  'el',
  'en',
  'just',
  'la',
  'las',
  'los',
  'of',
  'oh',
  'pues',
  'so',
  'the',
  'un',
  'una',
  'y',
  'ya'
])

// Curated bilingual intents. Phrases match whole captions after normalization, so
// "Hoy no salgo" never matches "Ya salgo". A trailing "?" only matches questions.
const INTENTS = {
  'on my way': [
    'ya voy',
    'voy',
    'voy en camino',
    'en camino',
    'ya salgo',
    'ya salí',
    'ya caigo',
    'ya vamos',
    'on my way',
    'on our way',
    'coming',
    'heading out',
    'heading over',
    'leaving now',
    'be there soon'
  ],
  'I have arrived': [
    'ya llegué',
    'llegué',
    'llegamos',
    'ya llegamos',
    'ya estoy aquí',
    'we’re here',
    'made it',
    'i made it'
  ],
  thanks: ['gracias', 'mil gracias', 'muchas gracias', 'thanks', 'thank you', 'thanks a million', 'thank you so much'],
  agreement: ['dale', 'de acuerdo', 'vale', 'sale', 'sure', 'agreed', 'ok', 'okay'],
  'count me in': ['me apunto', 'de una', 'de una pues', 'cuenten conmigo', 'count me in', 'I’m in', 'you bet'],
  done: ['listo', 'hecho', 'todo listo', 'done', 'all set'],
  'it works': ['quedó', 'ya quedó', 'funcionó', 'ya funciona', 'it works', 'it worked', 'it’s fixed'],
  hello: [
    'hola',
    'holi',
    'quiubo',
    'qué más pues?',
    'qué más?',
    'hi',
    'hi there',
    'hey',
    'hey there',
    'hello',
    'what’s up?'
  ],
  'good morning': ['buen día', 'buenos días', 'good morning'],
  'good night': ['buenas noches', 'good night'],
  'see you': ['nos vemos', 'chao', 'adiós', 'hasta luego', 'see you', 'see ya', 'bye', 'goodbye'],
  'what?': ['que?', 'cómo así?', 'perdón?', 'what?', 'wait what?', 'what do you mean?', 'excuse me?'],
  love: ['te quiero', 'te amo', 'te adoro', 'los queremos', 'love you', 'i love you', 'we love you guys'],
  apology: ['perdón', 'lo siento', 'sorry', 'I’m sorry', 'my bad'],
  refusal: ['ni loca', 'ni loco', 'ni de riesgos', 'ni de broma', 'not a chance', 'no chance', 'nope'],
  'running late': [
    'voy tarde',
    'llego tarde',
    'se nos hizo tarde',
    'salimos tarde',
    'running late',
    'I’m running late',
    'we’re running late',
    'running behind'
  ],
  'almost there': ['ya casi', 'casi', 'falta poco', 'ya falta poco', 'almost', 'almost there', 'almost ready'],
  'worn out': [
    'no puedo más',
    'sin pilas',
    'sin energía',
    'I’m wiped out',
    'out of energy',
    'exhausted',
    'I’m exhausted'
  ],
  relax: ['cero estrés', 'relax', 'tranqui', 'tranquilo', 'no stress', 'chill'],
  laughter: ['jaja', 'jajaja', 'jajajaja', 'qué risa', 'haha', 'hahaha', 'lol', 'that’s hilarious'],
  'one moment': [
    'solo un minuto',
    'un momento',
    'un segundo',
    'just a minute',
    'one moment',
    'one sec',
    'give me a minute'
  ],
  'I will handle it': [
    'yo me encargo',
    'yo lo arreglo',
    'déjamelo a mí',
    'I’ve got this',
    'I’ll fix it',
    'I’ll handle it',
    'leave it to me'
  ],
  'let’s go': ['vámonos', 'vamos', 'vamos?', 'let’s go', 'shall we go?'],
  coffee: ['un café', 'un café?', 'café?', 'cafecito', 'un tintico', 'coffee', 'coffee?', 'a little coffee'],
  hug: ['abrazo', 'abrazos', 'un abrazo', 'hug', 'hugs', 'big hug', 'sending a hug']
}

/** Lowercase, drop accents, apostrophes and punctuation, and shorten stretched letters ("Quéee" → "que"). */
const normalize = text =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’`]/gu, '')
    .replace(/(\p{L})\1{2,}/gu, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const NEGATIONS = new Set(
  [
    'aren’t',
    'cannot',
    'can’t',
    'couldn’t',
    'didn’t',
    'doesn’t',
    'don’t',
    'hasn’t',
    'haven’t',
    'isn’t',
    'never',
    'no',
    'nobody',
    'none',
    'nor',
    'not',
    'nothing',
    'wasn’t',
    'weren’t',
    'without',
    'won’t',
    'wouldn’t',
    'cero',
    'jamás',
    'nada',
    'nadie',
    'ni',
    'ninguna',
    'ninguno',
    'nunca',
    'sin',
    'tampoco'
  ].map(normalize)
)

const OPPOSITES = [
  ['abre', 'cierra'],
  ['after', 'before'],
  ['always', 'never'],
  ['antes', 'después'],
  ['approved', 'denied'],
  ['aprobada', 'denegada'],
  ['asleep', 'awake'],
  ['bye', 'hello'],
  ['chao', 'hola'],
  ['closed', 'open'],
  ['despertó', 'durmió'],
  ['down', 'up'],
  ['entrar', 'salir'],
  ['first', 'last'],
  ['gané', 'perdí'],
  ['ganamos', 'perdimos'],
  ['hate', 'love'],
  ['in', 'out'],
  ['less', 'more'],
  ['llegué', 'salí'],
  ['lose', 'win'],
  ['lost', 'won'],
  ['mas', 'menos'],
  ['mucho', 'poco'],
  ['no', 'si'],
  ['no', 'yes'],
  ['off', 'on'],
  ['odio', 'quiero'],
  ['primero', 'ultimo'],
  ['siempre', 'nunca'],
  ['start', 'stop']
].map(pair => pair.map(normalize))

const isQuestion = text => /[?¿]/u.test(String(text ?? ''))
const keyOf = text => {
  const words = normalize(text)
  return words && isQuestion(text) ? `${words} ?` : words
}

const intentByKey = new Map()
for (const [intent, phrases] of Object.entries(INTENTS)) {
  for (const phrase of phrases) {
    const key = keyOf(phrase)
    if (intentByKey.has(key)) throw new Error(`Intent phrase "${phrase}" is listed twice`)
    intentByKey.set(key, intent)
  }
}

const caption = value => {
  const text = String(value ?? '').trim()
  const key = keyOf(text)
  const tokens = normalize(text).split(' ').filter(Boolean)
  return {
    text,
    key,
    question: isQuestion(text),
    content: new Set(tokens.filter(token => !FILLER.has(token))),
    negated: tokens.some(token => NEGATIONS.has(token)),
    intent: intentByKey.get(key)
  }
}

const opposed = (x, y) =>
  OPPOSITES.some(
    ([one, two]) =>
      (x.has(one) && y.has(two) && !x.has(two) && !y.has(one)) ||
      (x.has(two) && y.has(one) && !x.has(one) && !y.has(two))
  )

/** Same words apart from filler, or at least three shared words with high overlap, and the same polarity. */
const nearMatch = (x, y) => {
  if (!x.key || !y.key || x.question !== y.question || x.negated !== y.negated || opposed(x.content, y.content))
    return false
  const shared = [...x.content].filter(token => y.content.has(token)).length
  const union = x.content.size + y.content.size - shared
  return (shared > 0 && shared === union) || (shared >= 3 && shared / union >= 0.6)
}

const quoted = (one, two) => (one === two ? `"${one}"` : `"${one}" and "${two}"`)

const compare = (a, b) => {
  const same = LANGUAGES.filter(([lang]) => a[lang].key && a[lang].key === b[lang].key)
  if (same.length === 2)
    return `Same captions in Spanish (${quoted(a.es.text, b.es.text)}) and English (${quoted(a.en.text, b.en.text)})`
  if (same.length === 1) {
    const [lang, name] = same[0]
    return `Same ${name} caption: ${quoted(a[lang].text, b[lang].text)}`
  }
  for (const [one, two] of [
    ['es', 'es'],
    ['en', 'en'],
    ['es', 'en'],
    ['en', 'es']
  ]) {
    if (a[one].intent && a[one].intent === b[two].intent)
      return `Same intent (${a[one].intent}): ${quoted(a[one].text, b[two].text)}`
  }
  for (const [lang, name] of LANGUAGES) {
    if (nearMatch(a[lang], b[lang])) return `Similar ${name} captions: ${quoted(a[lang].text, b[lang].text)}`
  }
  return null
}

/**
 * Find stickers whose captions look like likely duplicates. Advisory only.
 * @param {Array<{ id: string, es?: string, en?: string }>} stickers
 * @returns {Array<{ left: string, right: string, reason: string }>} Sorted by `left`, then `right`, with `left < right`.
 */
export function findSimilar(stickers) {
  if (!Array.isArray(stickers)) throw new TypeError('findSimilar expects an array of stickers')
  const seen = new Set()
  const prepared = stickers
    .map(sticker => {
      const id = sticker?.id
      if (typeof id !== 'string' || !id) throw new TypeError('Every sticker needs a string id')
      if (seen.has(id)) throw new Error(`Duplicate sticker id "${id}"`)
      seen.add(id)
      return { id, es: caption(sticker.es), en: caption(sticker.en) }
    })
    .toSorted((a, b) => (a.id < b.id ? -1 : 1))

  const results = []
  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const reason = compare(prepared[i], prepared[j])
      if (reason) results.push({ left: prepared[i].id, right: prepared[j].id, reason })
    }
  }
  return results
}
