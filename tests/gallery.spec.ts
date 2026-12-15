import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { unzipSync } from 'fflate'
import { all, home, imageUrl, packs, packUrl, route } from '../src/lib/catalog'
import { copy } from '../src/lib/copy'

for (const lang of ['es', 'en'] as const) {
  const t = copy[lang]
  test(`${lang} gallery links to the three original packs and individual files`, async ({ page, request }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(home(lang))
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(page.locator('.tile')).toHaveCount(all.length)
    await expect(page.locator('.ui-icon:empty')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(t.heading)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await Array.fromAsync(packs, async pack => {
      await expect(page.getByRole('link', { name: `${t.open} · ${pack.name}` })).toHaveAttribute(
        'href',
        route(lang, pack)
      )
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('link', { name: `${t.download} · ${pack.name}` }).click()
      ])
      const bytes = await readFile(await download.path())
      expect(bytes.equals(await readFile(`public${packUrl(pack)}`))).toBe(true)
      const files = unzipSync(bytes)
      await Promise.all(
        pack.stickers.map(async (sticker, index) => {
          const response = await request.get(imageUrl(sticker.id))
          expect(response.status()).toBe(200)
          const image = files[`${String(index + 1).padStart(3, '0')}.webp`]
          expect(image && (await response.body()).equals(image)).toBe(true)
        })
      )
    })
    expect(errors).toEqual([])
  })
  test(`${lang} previews a conversation and saves the selected sticker`, async ({ page }) => {
    await page.goto(home(lang))
    const first = page.locator('.sticker').first()
    await first.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('#position')).toHaveText(`1 / ${all.length}`)
    await dialog.getByRole('button', { name: t.dark }).click()
    await expect(dialog.locator('.chat')).toHaveClass(/dark/u)
    await page.keyboard.press('ArrowLeft')
    await expect(dialog.locator('#position')).toHaveText(`${all.length} / ${all.length}`)
    await dialog.getByRole('button', { name: t.next }).click()
    await expect(dialog.locator('#picture img')).toHaveAttribute('src', '/stickers/fiesta.webp')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('link', { name: t.save }).click()
    ])
    expect(download.suggestedFilename()).toBe('santi020k-fiesta.webp')
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    await page.goto(`${home(lang)}#sticker-tengo-otra-idea`)
    await expect(dialog.locator('#picture img')).toHaveAttribute('src', '/stickers/tengo-otra-idea.webp')
    await expect(dialog.locator('#question')).not.toBeEmpty()
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
    await dialog.getByRole('button', { name: t.copyLink }).click()
    await expect(dialog.locator('#feedback')).toHaveText(page.url())
    await dialog.getByRole('button', { name: t.close }).click()
    await expect(page).toHaveURL(home(lang))
  })
  test(`${lang} searches in both languages and resets empty filters`, async ({ page }) => {
    await page.goto(home(lang))
    const input = page.getByRole('searchbox')
    await input.fill('BENDICION')
    const matches = page.locator('.tile:visible')
    await expect(matches).toHaveCount(1)
    await expect(matches).toHaveAttribute('data-id', 'que-bendicion')
    await page.locator('[data-filter="plans"]').click()
    await expect(page.locator('#empty')).toBeVisible()
    await page.getByRole('button', { name: t.reset }).click()
    await expect(matches).toHaveCount(all.length)
    await page.locator('[data-filter="meme"]').click()
    await expect(page.locator('[data-pack="Memes del parche"]:visible')).toHaveCount(8)
    await page.locator('[data-filter="all"]').click()
    await input.fill('idea')
    await expect(page.locator('[data-id="tengo-otra-idea"]')).toBeVisible()
    await input.fill('popcorn')
    await expect(matches).toHaveAttribute('data-id', 'yo-viendo-el-chisme')
    await page.locator('#clear').click()
    await expect(matches).toHaveCount(all.length)
  })
  test(`${lang} pack pages keep the installation guide and Council add-on accessible`, async ({ page }) => {
    await Array.fromAsync(packs, async pack => {
      await page.goto(route(lang, pack))
      await expect(page.locator('h1')).toHaveText(pack.name)
      await expect(page.locator('.tile')).toHaveCount(pack.stickers.length)
      await expect(page.locator('.languages a:not([aria-current])')).toHaveAttribute(
        'href',
        route(lang === 'es' ? 'en' : 'es', pack)
      )
      await expect(page.locator('.detail .primary')).toHaveAttribute('href', packUrl(pack))
      await page.locator('nav .guide-link').click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toContainText('Sticker Maker Studio')
      await expect(dialog).toContainText('Android')
      await dialog.getByRole('button', { name: t.close }).click()
      await expect(dialog).not.toBeVisible()
      if (pack.extra) {
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('link', { name: t.extra }).click()
        ])
        expect(download.suggestedFilename()).toBe(pack.extra.file)
      }
    })
  })
}

test('favorites persist across languages and can be removed in the viewer', async ({ page }) => {
  await page.goto('/')
  await page.locator('.tile .heart').first().click()
  await page.goto('/en/')
  await expect(page.locator('#liked-total')).toHaveText('1')
  await page.locator('.saved').click()
  await expect(page.locator('.tile:visible')).toHaveCount(1)
  await page.locator('#exit-favorites').click()
  await expect(page.locator('.tile:visible')).toHaveCount(all.length)
  await page.locator('.saved').click()
  await expect(page.locator('.tile:visible')).toHaveCount(1)
  await page.locator('.sticker:visible').click()
  await page.locator('#like').click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page.locator('#empty-saved')).toBeVisible()
  await page.locator('#browse').click()
  await expect(page.locator('.tile:visible')).toHaveCount(all.length)
})

test('pack downloads, individual links and instructions work without scripts', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('.pack .round')).toHaveCount(packs.length)
  await expect(page.locator('.sticker[download]')).toHaveCount(all.length)
  await expect(page.locator('#guide')).toBeVisible()
  await expect(page.locator('.interactive:visible')).toHaveCount(0)
  await context.close()
})

test('the public catalog exposes every pack and sticker at its canonical path', async ({ request }) => {
  const response = await request.get('/catalog.json')
  expect(response.ok()).toBe(true)
  expect(await response.json()).toEqual({
    version: 1,
    packs: packs.map(pack => ({
      ...pack,
      download: `/downloads/${pack.id}.wastickers`,
      stickers: pack.stickers.map(sticker => ({ ...sticker, image: `/stickers/${sticker.id}.webp` }))
    }))
  })
})
