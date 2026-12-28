import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { unzipSync } from 'fflate'
import { findSimilar } from './sticker-similarity.mjs'

const references = [
  [
    'Santi',
    'Black frames, blond streak, eyebrow stud and short goatee. Use the straight mustache.',
    'santi-dale',
    'santi-parce',
    'santi-como-asi'
  ],
  [
    'Aleja',
    'Long straight dark hair, strong brows, gold earrings and expressive eyes.',
    'aleja-holaaa',
    'aleja-aja',
    'aleja-me-encanta'
  ],
  [
    'Zero',
    'Felt ferret with a cream tuft, dark eye mask, bead eyes and dark paws.',
    'zero-te-escucho',
    'zero-que',
    'zero-ya-sali'
  ],
  [
    'Noah',
    'Copper coat, white chest, pink nose, folded ears and pink bandana.',
    'noah-buen-dia',
    'noah-perdon',
    'noah-aqui-estoy'
  ],
  [
    'Emma',
    'Short black coat, white chin and chest, blue spotted bandana and uneven ears.',
    'emma-dijeron-comida',
    'emma-yo-no-fui',
    'emma-como-asi'
  ],
  [
    'Kloeh',
    'Long black and white coat, white blaze and muzzle, fluffy ears and pink bandana.',
    'kloeh-porfa',
    'kloeh-ya-voy',
    'kloeh-conta-pues'
  ]
]

const output = '.work/sticker-review'
const catalog = 'src/data/packs.json'
const htmlText = text =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

function load(read) {
  const stickers = new Map()
  for (const pack of JSON.parse(read(catalog))) {
    if (!/^[a-z0-9-]+$/u.test(pack.id)) throw new Error('Invalid pack ID')
    const files = unzipSync(read(`public/downloads/${pack.id}.wastickers`))
    for (const [index, sticker] of pack.stickers.entries()) {
      const { id } = sticker
      const bytes = files[`${String(index + 1).padStart(3, '0')}.webp`]
      if (!bytes || !/^[a-z0-9-]+$/u.test(id) || stickers.has(id)) throw new Error(`Check sticker ${id} in ${pack.id}`)
      const hash = createHash('sha256').update(bytes).digest('hex')
      stickers.set(id, { ...sticker, name: pack.name, retired: pack.deprecated, bytes, hash })
    }
  }
  return stickers
}

function previous(base) {
  const commit = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`], {
    encoding: 'utf8'
  }).trim()
  return load(path => execFileSync('git', ['show', `${commit}:${path}`], { maxBuffer: 16 * 1024 * 1024 }))
}

function image(item) {
  return `<a href="${item.hash}.webp"><img loading="lazy" src="${item.hash}.webp" alt="${htmlText(item.es)}"></a>`
}

function characterSheet(items) {
  const rows = references.map(([name, note, ...ids]) => {
    const samples = ids.map(id => {
      const item = items.get(id)
      if (!item || item.retired) throw new Error(`Check character reference ${id}`)
      return image(item)
    })
    return `<article><header><h3>${name}</h3>${note}</header><div class="samples">${samples.join('')}</div></article>`
  })
  return `<section id="references"><h2>Character references</h2><div class="grid">${rows.join('')}</div></section>`
}

function card(item, old) {
  const art = image(item)
  return `<article id="sticker-${item.id}">
    <div class="pair">${art}${art}</div>
    <h3 lang="es">${htmlText(item.es)}</h3>${htmlText(item.en)}
    <small>${htmlText(item.name)} · ${item.id}${item.retired ? ' · Retired' : ''}</small>
    ${old ? `<details><summary>Previous version</summary>${image(old)}<p>${htmlText(old.es)} · ${htmlText(old.en)}</p></details>` : ''}
    </article>`
}

function report(items, old, base) {
  const all = [...items.values()]
  const selected = all.filter(({ id, hash, es, en }) => {
    const prior = old.get(id)
    return !prior || prior.hash !== hash || prior.es !== es || prior.en !== en
  })
  const focus = new Set(selected.map(item => item.id))
  const matches = findSimilar(all).filter(({ left, right }) => focus.has(left) || focus.has(right))
  const seen = new Map()
  for (const { id, hash } of all) {
    const original = seen.get(hash)
    if (!original) seen.set(hash, id)
    else if (focus.has(original) || focus.has(id)) matches.push({ left: original, right: id, reason: 'Identical WebP' })
  }
  const pairs = matches.map(({ left, right, reason }) => {
    const examples = [left, right].map(id => {
      const item = items.get(id)
      return `<div>${image(item)}<strong lang="es">${htmlText(item.es)}</strong>${htmlText(item.en)}<small>${htmlText(item.name)} · ${id}</small></div>`
    })
    return `<article><b>${htmlText(reason)}</b><div class="pair">${examples.join('')}</div></article>`
  })
  const groups = Map.groupBy(all, item => item.name)
  const packs = Array.from(
    groups,
    ([name, stickers]) =>
      `<details><summary>${htmlText(name)} (${stickers.length})</summary><div class="grid">${stickers.map(item => card(item)).join('')}</div></details>`
  )
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sticker review</title><style>
  *{box-sizing:border-box}body{margin:auto;max-width:1150px;padding:16px;background:#f5f3ee;color:#282330;font:16px/1.45 system-ui}
  h1,h2,h3,p{margin:0 0 8px}a{color:#5832ac}a:focus-visible,summary:focus-visible{outline:3px solid #7634dc}
  section{padding:20px 0}nav{display:flex;gap:16px;flex-wrap:wrap}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}
  article,details{background:white;border-radius:16px;padding:16px;overflow-wrap:anywhere}
  details{margin:8px 0;border:1px solid #dedbe3}summary{cursor:pointer;font-weight:bold}
  details[open]>summary{margin-bottom:16px}
  .pair,.samples{display:flex;gap:6px;margin:10px 0;text-align:center;justify-content:center}
  .pair>*{width:50%;min-width:0}img{display:block;width:100px;max-width:100%;height:auto;margin:auto}
  .pair>a{background:#f1efec;border-radius:10px;padding:6px 0}.pair>a+a{background:#22202d}
  small,strong{display:block}small{margin-top:6px;color:#655d73}
  #references{padding:20px;background:#eae4fa;border-radius:20px}
  #references .grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
  .samples img{width:152px}.samples a{min-width:0}
  #sheet:has(#faces:checked) .pair img{clip-path:inset(0 0 32% 0)}
  #sheet:has(#faces:checked) article>:not(.pair){display:none}
  #sheet>label{display:block;margin:12px 0}
  </style><main>
  <h1>Sticker review</h1><p>Open any image for the original WebP. Compare the expression before reading the words.</p>
  <nav><a href="#sheet">Contact sheet</a><a href="#matches">Similar replies</a><a href="#references">Characters</a><a href="#packs">All packs</a></nav>
  <section><h2>Before release</h2>
  <label><input type="checkbox"> The expression reads at 100 px on both backgrounds. The pose and joke add something new.</label><br>
  <label><input type="checkbox"> Faces, colors and markings match the references. Each limb, finger and ear belongs to the right character.</label><br>
  <label><input type="checkbox"> Grips, overlaps and shadows make sense. No stray pixels, cropped outlines or accidental symbols.</label><br>
  <label><input type="checkbox"> Lettering, accents and punctuation match the Spanish. Voseo and English replies sound natural.</label></section>
  ${characterSheet(items)}
  <section id="sheet"><h2>${base ? `Changes since ${htmlText(base)}` : 'Contact sheet'} · ${selected.length}</h2>
  <label><input id="faces" type="checkbox"> Focus on expressions. Hide labels and the bottom third of each sticker.</label>
  <div class="grid">${selected.map(item => card(item, old.get(item.id))).join('') || 'No new or changed stickers.'}</div></section>
  <section id="matches"><h2>Similar replies · ${pairs.length}</h2><p>Compare intent, pose and punchline. Some repeats across characters are deliberate.</p><div class="grid">${pairs.join('')}</div></section>
  <section id="packs"><h2>All packs</h2>${packs.join('')}</section></main></html>`
}

const {
  values: { base: revision }
} = parseArgs({ options: { base: { type: 'string' } } })
const current = load(readFileSync)
const baseline = revision ? previous(revision) : new Map()
const html = report(current, baseline, revision)
mkdirSync(output, { recursive: true })
const images = new Map([...current.values(), ...baseline.values()].map(item => [item.hash, item.bytes]))
for (const [hash, bytes] of images) writeFileSync(`${output}/${hash}.webp`, bytes)
writeFileSync(`${output}/index.html`, html)
console.log(`Open ${output}/index.html`)
