import { normalize } from './search'

const shown = 4

interface Profile {
  card: HTMLElement
  mood: string
  pack: string
  cast: string[]
  words: Set<string>
}

/**
 * Suggests reactions with the same mood and the most distinctive shared keywords. Words that most
 * of a pack shares, such as “ferret” or “dogs”, carry little weight, so suggestions vary by meaning.
 */
function relatedTo(profiles: Profile[], frequency: Map<string, number>, current: HTMLElement, total: number) {
  const self = profiles.find(profile => profile.card === current)
  if (!self) return []
  const weight = (word: string) => {
    const count = frequency.get(word) ?? total
    return count > Math.max(2, total * 0.08) ? 0 : Math.log(total / count)
  }
  return profiles
    .flatMap((profile, order) => {
      if (profile.card === current || profile.card.dataset.retired) return []
      let score = profile.mood === self.mood ? 2 : 0
      for (const word of profile.words) if (self.words.has(word)) score += weight(word)
      if (profile.cast.some(person => self.cast.includes(person))) score += 0.5
      if (profile.pack === self.pack) score -= 0.5
      return score >= 1.5 ? [{ card: profile.card, score, order }] : []
    })
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, shown)
    .map(item => item.card)
}

function profileOf(card: HTMLElement): Profile {
  const { mood = '', pack = '', cast = '', keywords = '' } = card.dataset
  return {
    card,
    mood,
    pack,
    cast: cast.split(' ').filter(Boolean),
    words: new Set(
      normalize(keywords)
        .split(' ')
        .filter(word => word.length > 3)
    )
  }
}

/** Fills the preview's related row. Returns the function to call with each shown sticker. */
export function setupRelated(cards: HTMLElement[], open: (card: HTMLElement) => void) {
  const section = document.querySelector<HTMLElement>('#related')
  const list = section?.querySelector<HTMLElement>('#related-list')
  const template = section?.querySelector<HTMLTemplateElement>('#related-item')
  if (!section || !list || !template) return
  let profiles: Profile[] | undefined
  const frequency = new Map<string, number>()
  const byId = new Map(cards.map(card => [card.dataset.id ?? '', card]))
  list.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-related]') : null
    const card = byId.get(button?.dataset.related ?? '')
    if (card) open(card)
  })
  return (card: HTMLElement) => {
    if (!profiles) {
      profiles = cards.map(profileOf)
      for (const { words } of profiles) for (const word of words) frequency.set(word, (frequency.get(word) ?? 0) + 1)
    }
    const available = document.documentElement.classList.contains('offline')
      ? profiles.filter(profile => profile.card.querySelector('.heart')?.getAttribute('aria-pressed') === 'true')
      : profiles
    const picks = relatedTo(available, frequency, card, profiles.length)
    list.replaceChildren(
      ...picks.flatMap(pick => {
        const item = template.content.firstElementChild?.cloneNode(true)
        if (!(item instanceof HTMLElement)) return []
        const button = item.querySelector<HTMLElement>('button')
        const img = item.querySelector('img')
        const id = pick.dataset.id ?? ''
        const caption = pick.dataset.caption ?? id
        if (!button || !img) return []
        button.dataset.related = id
        button.setAttribute('aria-label', caption)
        button.title = caption
        img.src = `/thumbs/192/${encodeURIComponent(id)}.webp`
        return [item]
      })
    )
    section.hidden = !picks.length
  }
}
