import { readFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'
import { createLumenQRCode } from '@santi020k/lumen-core/qr-code'
import { unzipSync } from 'fflate'
import sharp from 'sharp'

test.use({ reducedMotion: 'reduce' })

const trio = ['santi-que-mas-pues', 'aleja-holaaa', 'zero-te-escucho']
const visible = (page: Page) => page.locator('.tile:visible')
const ids = (page: Page, selector: string) =>
  page
    .locator(selector)
    .evaluateAll(items => items.map(item => (item as HTMLElement).dataset.value ?? item.getAttribute('data-id')))

async function favoriteTrio(page: Page) {
  await Array.fromAsync(trio, id => page.locator(`[data-id="${id}"] .heart`).click())
  await page.locator('.saved').click()
  await page.locator('#collections summary').click()
}

/** Mean squared difference between a 96 × 96 tray icon and a downscaled sticker. */
async function distance(icon: Uint8Array, sticker: Buffer) {
  const raw = (input: Buffer | Uint8Array) => sharp(input).resize(96, 96).ensureAlpha().raw().toBuffer()
  const [a, b] = await Promise.all([raw(Buffer.from(icon)), raw(sticker)])
  return a.reduce((sum, value, index) => sum + (value - (b[index] ?? 0)) ** 2, 0) / a.length
}

for (const [lang, path, caption] of [
  ['es', '/', 'Te escucho'],
  ['en', '/en/', 'I’m listening']
] as const) {
  test(`${lang} search ranks exact captions first and joins a character with a conversation`, async ({ page }) => {
    await page.goto(path)
    const search = page.getByRole('searchbox')
    await search.fill(caption)
    await expect(visible(page).first()).toHaveAttribute('data-id', 'zero-te-escucho')
    await search.fill(lang === 'es' ? 'Zero audio' : 'Zero voice note')
    await expect(visible(page)).toHaveCount(1)
    await expect(visible(page)).toHaveAttribute('data-id', 'zero-te-escucho')
    // “Con Aleja” still names the pack, not any Aleja sticker with “con” in it.
    await search.fill('Con Aleja')
    await expect(visible(page)).toHaveCount(26)
    await expect(page.locator('[data-pack="Con Aleja"]:visible')).toHaveCount(26)
    await page.locator('#clear').click()
    const tiles = page.locator('.wall > .tile')
    expect(await tiles.first().getAttribute('data-id')).toBe('santi-que-mas-pues')
  })
}

test('short answers match whole words and moods, and emojis find reactions', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('searchbox')
  await search.fill('no')
  await expect(page.locator('[data-id="aleja-ni-loca"]')).toBeVisible()
  await expect(page.locator('[data-id="noah-buen-dia"]')).toBeHidden()
  await search.fill('sí')
  await expect(page.locator('[data-id="zero-listo"]')).toBeVisible()
  await expect(page.locator('[data-id="zero-te-escucho"]')).toBeHidden()
  const total = await page.locator('.tile').count()
  await Array.fromAsync(['😂', '❤️', '👍'], async emoji => {
    await search.fill(emoji)
    const count = await visible(page).count()
    expect(count, emoji).toBeGreaterThan(0)
    expect(count, emoji).toBeLessThan(total)
  })
  await search.fill('👍')
  await expect(page.locator('[data-id="zero-listo"]')).toBeVisible()
  await search.fill('🦄')
  await expect(page.locator('#empty')).toBeVisible()
})

test('Santi’s page leaves out the stickers he is not in', async ({ page }) => {
  await page.goto('/characters/santi/')
  await expect(page.locator('[data-id="besitos"], [data-id="se-durmio"]')).toHaveCount(0)
  await expect(page.locator('[data-id="vos-y-yo"]')).toHaveCount(1)
  await page.goto('/en/characters/aleja/')
  await expect(page.locator('[data-id="besitos"]')).toHaveCount(1)
  await expect(page.locator('[data-id="se-durmio"]')).toHaveCount(1)
})

test('the preview suggests related reactions and swipes between results', async ({ page }) => {
  await page.goto('/en/#sticker-zero-te-escucho')
  const related = page.locator('#related-list button')
  await expect(page.locator('#related')).toBeVisible()
  expect(await related.count()).toBeGreaterThan(0)
  expect(await related.count()).toBeLessThanOrEqual(4)
  await expect(page.locator('#related-list [data-related="zero-te-escucho"]')).toHaveCount(0)
  const target = await related.first().getAttribute('data-related')
  await related.first().click()
  await expect(page.locator('#save')).toHaveAttribute('download', `santi020k-${target}.webp`)
  await expect(page.locator('#caption')).toBeFocused()
  await page.keyboard.press('Escape')

  await page.locator('.tile .sticker').first().click()
  const total = await visible(page).count()
  await expect(page.locator('#position')).toHaveText(`1 / ${total}`)
  const chat = page.locator('.chat')
  const box = await chat.boundingBox()
  if (!box) throw new Error('No chat area')
  const y = box.y + box.height / 2
  const swipe = async (from: number, to: number) => {
    const init = { pointerId: 7, pointerType: 'touch', isPrimary: true, clientY: y }
    await chat.dispatchEvent('pointerdown', { ...init, clientX: box.x + from })
    await chat.dispatchEvent('pointerup', { ...init, clientX: box.x + to })
  }
  await swipe(box.width - 20, 20)
  await expect(page.locator('#position')).toHaveText(`2 / ${total}`)
  await swipe(20, box.width - 20)
  await expect(page.locator('#position')).toHaveText(`1 / ${total}`)
  // A short or vertical drag does not change the sticker.
  await swipe(100, 80)
  await expect(page.locator('#position')).toHaveText(`1 / ${total}`)
})

test('collections keep a custom order and cover through saving and export', async ({ page, request }) => {
  await page.goto('/en/')
  await favoriteTrio(page)
  const rows = '#collections-order li'
  expect(await ids(page, rows)).toEqual(trio)
  await page.locator(`${rows}[data-value="santi-que-mas-pues"] [data-slot="reorderable-list-move-down"]`).click()
  const order = ['aleja-holaaa', 'santi-que-mas-pues', 'zero-te-escucho']
  await expect.poll(() => ids(page, rows)).toEqual(order)
  const cover = page.locator('[data-cover="zero-te-escucho"]')
  await cover.click()
  await expect(cover).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-cover="aleja-holaaa"]')).toHaveAttribute('aria-pressed', 'false')
  await page.locator('#collections-name').fill('Ordered')
  await page.locator('#collections-save').click()
  await page.reload()
  await page.locator('#collections summary').click()
  await page.locator('#collections-none').click()
  await page.locator('#collections-saved').selectOption('Ordered')
  await page.locator('#collections-open').click()
  expect(await ids(page, rows)).toEqual(order)
  await expect(cover).toHaveAttribute('aria-pressed', 'true')

  const pending = page.waitForEvent('download')
  await page.locator('#collections-export').click()
  const files = unzipSync(await readFile(await (await pending).path()))
  const sources = await Promise.all(
    order.map(async id => Buffer.from(await (await request.get(`/stickers/${id}.webp`)).body()))
  )
  sources.forEach((bytes, index) => {
    expect(files[`00${index + 1}.webp`]).toEqual(new Uint8Array(bytes))
  })
  const icon = files['cover.png'] ?? new Uint8Array()
  const [first, , chosen] = await Promise.all(sources.map(bytes => distance(icon, bytes)))
  expect(chosen).toBeLessThan(first ?? 0)
})

test('a shared link opens the pack without names or favorites and rejects bad links', async ({ browser, page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.goto('/')
  await favoriteTrio(page)
  await page
    .locator('#collections-order li[data-value="zero-te-escucho"] [data-slot="reorderable-list-move-up"]')
    .click()
  await page.locator('[data-cover="aleja-holaaa"]').click()
  await page.locator('#collections-name').fill('Mi grupo privado')
  await page.locator('#collections-share').click()
  await expect(page.locator('#collections-qr img')).toBeVisible()
  const status = (await page.locator('#collections-status').textContent()) ?? ''
  const url = status.match(/https?:\/\/\S+/u)?.[0] ?? ''
  expect(url).toContain('/#collection=santi-que-mas-pues,zero-te-escucho,aleja-holaaa&cover=aleja-holaaa')
  expect(url).not.toMatch(/grupo|privado/iu)
  const qr = createLumenQRCode(url)
  if (qr.status !== 'ready') throw new Error('Cannot encode collection')
  await expect(page.locator('#collections-qr img')).toHaveAttribute('src', qr.src)
  await page.locator('[data-cover="zero-te-escucho"]').click()
  await expect(page.locator('#collections-qr')).toBeHidden()

  // A fresh context has no favorites or collections of its own.
  const recipient = await browser.newPage()
  await recipient.goto(url)
  await expect(recipient.locator('#collections')).toHaveAttribute('open', '')
  await expect(recipient.locator('#collections-status')).toHaveText(/pack compartido con 3 stickers/u)
  expect(await ids(recipient, '#collections-order li')).toEqual([
    'santi-que-mas-pues',
    'zero-te-escucho',
    'aleja-holaaa'
  ])
  await expect(recipient.locator('[data-cover="aleja-holaaa"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(recipient.locator('#collections-name')).toHaveValue('')
  await expect(recipient.locator('#collections-export')).toBeEnabled()
  await expect(recipient.locator('#liked-total')).toHaveText('')
  expect(await recipient.evaluate(() => localStorage.getItem('santi020k.stickers.favorites.v1'))).toBeNull()
  await expect(recipient).toHaveURL(url)
  await recipient.reload()
  await expect(recipient.locator('#collections-order li')).toHaveCount(3)
  await recipient.locator('[hreflang="en"]:visible').click()
  await expect(recipient.locator('#collections-status')).toContainText('shared pack')
  await expect(recipient.locator('[data-cover="aleja-holaaa"]')).toHaveAttribute('aria-pressed', 'true')

  await recipient.goto(new URL('/en/#collection=..%2Fetc,%3Cscript%3E,zero-te-escucho', url).href)
  await expect(recipient.locator('#collections-status')).toHaveText('This link doesn’t contain a valid pack.')
  // A malformed link can't displace the selection currently being edited.
  await expect(recipient.locator('#collections-order li')).toHaveCount(3)
  await recipient.close()
})
