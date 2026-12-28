import assert from 'node:assert/strict'
import test from 'node:test'
import packs from '../src/data/packs.json' with { type: 'json' }
import { findSimilar } from './sticker-similarity.mjs'

const sticker = (id, es, en) => ({ id, es, en })
const pairs = stickers => findSimilar(stickers).map(({ left, right }) => `${left}|${right}`)
const reasonFor = (stickers, left, right) =>
  findSimilar(stickers).find(pair => pair.left === left && pair.right === right)?.reason

test('captions match after accents, punctuation and stretched letters are ignored', () => {
  const stickers = [sticker('zero-que', '¿Qué?', 'What?'), sticker('aleja-queee', '¿Quéee?', 'Whaaat?')]
  assert.deepEqual(findSimilar(stickers), [
    {
      left: 'aleja-queee',
      right: 'zero-que',
      reason: 'Same captions in Spanish ("¿Quéee?" and "¿Qué?") and English ("Whaaat?" and "What?")'
    }
  ])
  assert.equal(
    reasonFor(
      [sticker('zero-listo', '¡Listo!', 'All set!'), sticker('santi-listo', 'Listo', 'Done')],
      'santi-listo',
      'zero-listo'
    ),
    'Same Spanish caption: "Listo" and "¡Listo!"'
  )
  assert.equal(
    reasonFor(
      [sticker('between-aqui-estoy', 'Aquí estoy', 'I’m here'), sticker('aleja-ya-llegue', 'Ya llegué', 'I’m here')],
      'aleja-ya-llegue',
      'between-aqui-estoy'
    ),
    'Same English caption: "I’m here"'
  )
})

test('curated intents link different wordings of the same message', () => {
  const stickers = [
    sticker('kloeh-ya-voy', '¡Ya voy!', 'On my way!'),
    sticker('voy-en-camino', 'Voy en camino', 'Heading over'),
    sticker('ya-salgo', 'Ya salgo', 'Leaving now')
  ]
  assert.deepEqual(findSimilar(stickers), [
    { left: 'kloeh-ya-voy', right: 'voy-en-camino', reason: 'Same intent (on my way): "¡Ya voy!" and "Voy en camino"' },
    { left: 'kloeh-ya-voy', right: 'ya-salgo', reason: 'Same intent (on my way): "¡Ya voy!" and "Ya salgo"' },
    { left: 'voy-en-camino', right: 'ya-salgo', reason: 'Same intent (on my way): "Voy en camino" and "Ya salgo"' }
  ])
  assert.equal(
    reasonFor([sticker('x', 'Gracias', 'Cheers'), sticker('y', 'Te debo una', 'Thank you')], 'x', 'y'),
    'Same intent (thanks): "Gracias" and "Thank you"'
  )
})

test('near matches ignore filler words and tolerate one small addition', () => {
  assert.equal(
    reasonFor(
      [
        sticker('a', 'Mi primera chamba', 'My first day on the job'),
        sticker('b', 'Mi primera chamba, pues', 'First day at work')
      ],
      'a',
      'b'
    ),
    'Similar Spanish captions: "Mi primera chamba" and "Mi primera chamba, pues"'
  )
  assert.equal(
    reasonFor(
      [
        sticker('a', 'Fede trabaja en el portátil', 'Fede works on his laptop'),
        sticker('b', 'Fede trabaja en su portátil nuevo', 'Fede codes on a new laptop')
      ],
      'a',
      'b'
    ),
    'Similar Spanish captions: "Fede trabaja en el portátil" and "Fede trabaja en su portátil nuevo"'
  )
})

test('negations, questions and opposites are not reported', () => {
  const cases = [
    [sticker('a', 'Ya salgo', 'Leaving now'), sticker('b', 'Hoy no salgo', 'Staying in tonight')],
    [sticker('a', 'Yo fui', 'It was me'), sticker('b', 'Yo no fui', 'Wasn’t me')],
    [sticker('a', 'Todo bien', 'All good'), sticker('b', 'Nada bien', 'Not good')],
    [sticker('a', 'Todo bien', 'All good'), sticker('b', '¿Todo bien?', 'You okay?')],
    [sticker('a', 'Perdón', 'Sorry'), sticker('b', '¿Perdón?', 'Excuse me?')],
    [sticker('a', 'Moción aprobada', 'Motion approved'), sticker('b', 'Moción denegada', 'Motion denied')],
    [
      sticker('a', 'Ganamos el partido de fútbol hoy', 'We won the football match today'),
      sticker('b', 'Perdimos el partido de fútbol hoy', 'We lost the football match today')
    ],
    [sticker('a', 'Falta poco', 'Almost there'), sticker('b', '¿Falta mucho?', 'Are we there yet?')]
  ]
  for (const stickers of cases) assert.deepEqual(findSimilar(stickers), [], stickers.map(item => item.es).join(' / '))
})

test('short captions that only share a couple of words stay apart', () => {
  const cases = [
    [sticker('a', 'Yo me encargo', 'I’ve got this'), sticker('b', '¡Vos podés!', 'You’ve got this!')],
    [sticker('a', 'Otra más', 'One more'), sticker('b', '¡Otra foto!', 'One more photo!')],
    [sticker('a', 'Me encanta', 'I love it'), sticker('b', 'Te amo', 'I love you')],
    [
      sticker('a', 'Se abre la sesión', 'The session is open'),
      sticker('b', 'Se levanta la sesión', 'Session adjourned')
    ],
    [sticker('a', '¡Ya sé!', 'I’ve got it!'), sticker('b', '¡Ya!', 'Now!')]
  ]
  for (const stickers of cases) assert.deepEqual(findSimilar(stickers), [], stickers.map(item => item.es).join(' / '))
})

test('results are sorted and independent of input order', () => {
  const stickers = [
    sticker('zero-holi', '¡Holi!', 'Hi there!'),
    sticker('quiubo', '¡Quiubo!', 'Hey there!'),
    sticker('aleja-holaaa', '¡Holaaa!', 'Heyyy!'),
    sticker('santi-gracias', 'Gracias', 'Thanks')
  ]
  const result = findSimilar(stickers)
  assert.deepEqual(findSimilar(stickers.toReversed()), result)
  assert.deepEqual(
    result.map(({ left, right }) => `${left}|${right}`),
    ['aleja-holaaa|quiubo', 'aleja-holaaa|zero-holi', 'quiubo|zero-holi']
  )
  for (const { left, right } of result) assert.ok(left < right)
})

test('input must be an array of stickers with unique string ids', () => {
  assert.throws(() => findSimilar(null), TypeError)
  assert.throws(() => findSimilar([{ es: 'Hola' }]), TypeError)
  assert.throws(
    () => findSimilar([sticker('a', 'Hola', 'Hi'), sticker('a', 'Chao', 'Bye')]),
    /Duplicate sticker id "a"/u
  )
  assert.deepEqual(findSimilar([]), [])
  assert.deepEqual(findSimilar([{ id: 'a' }, { id: 'b' }]), [])
})

test('the catalog reports known duplicates and skips known lookalikes', () => {
  const stickers = packs.flatMap(pack => pack.stickers ?? [])
  const found = new Set(pairs(stickers))
  const ids = new Set(stickers.map(item => item.id))
  for (const pair of findSimilar(stickers)) {
    assert.ok(ids.has(pair.left) && ids.has(pair.right) && pair.left < pair.right, `${pair.left}|${pair.right}`)
    assert.ok(pair.reason.length > 0)
  }
  for (const pair of [
    'kloeh-ya-voy|ya-caigo',
    'kloeh-ya-voy|zero-ya-sali',
    'aleja-ya-llegue|santi-ya-llegue',
    'between-aqui-estoy|noah-aqui-estoy',
    'lumen-quedo|ya-quedo',
    'aleja-gracias|mil-gracias',
    'between-ya-falta-poco|falta-poco'
  ])
    assert.ok(found.has(pair), `expected ${pair}`)
  for (const pair of [
    'santi-todo-bien|todo-ok',
    'aleja-perdon|noah-perdon',
    'mocion-aprobada|mocion-denegada',
    'se-abre-la-sesion|se-levanta-la-sesion',
    'se-desperto|se-durmio',
    'falta-poco|roadscore-falta-mucho',
    'noah-vos-podes|yo-me-encargo',
    'otra-foto|postlens-otra-mas',
    'hoy-no-salgo|santi-voy'
  ])
    assert.ok(!found.has(pair), `unexpected ${pair}`)
})
