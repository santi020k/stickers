import assert from 'node:assert/strict'
import test from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { containsPrivateInvite, containsPrivateLink } from './check-public-privacy.mjs'

const host = ['chat', 'whatsapp', 'com'].join('.')
const invite = `https://${host}/example-token`

test('private invitation and contact links are detected in source and encoded markup', () => {
  for (const link of [
    invite,
    invite.toUpperCase(),
    invite.replaceAll('/', '\\/'),
    invite.replaceAll('.', '\\u002e'),
    invite.replaceAll('.', '\\x2e'),
    encodeURIComponent(encodeURIComponent(invite)),
    invite.replaceAll('/', '&#47;'),
    invite.replaceAll('.', '&#x2e;'),
    invite.replaceAll('.', '&period;').replaceAll('/', '&sol;'),
    `https://${['wa', 'me'].join('.')}/example-phone`,
    `https://${['api', 'whatsapp', 'com'].join('.')}/send?phone=example`,
    `https://${['whatsapp', 'com'].join('.')}/channel/example`,
    ['whatsapp:', '//chat?code=example'].join('')
  ]) {
    assert.equal(containsPrivateInvite(link), true)
  }
})

test('public app and sticker pages pass without exposing private contacts', () => {
  assert.equal(containsPrivateInvite('Install on WhatsApp https://faq.whatsapp.com/'), false)
  assert.equal(containsPrivateInvite('https://getstickerpack.com/publisher/santi020k'), false)
  assert.equal(containsPrivateInvite('width: 100%; malformed escape %ff; &#99999999;'), false)
})

test('compressed sticker pack metadata is checked before publication', () => {
  const pack = zipSync({ 'author.txt': strToU8(invite.repeat(5)) })
  assert.equal(containsPrivateLink('pack.wastickers', Buffer.from(pack)), true)
})
