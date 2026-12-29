import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import sharp from 'sharp'

test.use({ reducedMotion: 'reduce' })

test('conversation search, filters and personal preview text survive navigation as intended', async ({ page }) => {
  await page.goto('/')
  await page.locator('#query').fill('voice note')
  await expect(page.locator('.tile:visible')).toHaveCount(4)
  await expect(page.locator('[data-filter="pets"]')).toBeHidden()
  await page.locator('.more-filters > summary').click()
  await page.locator('[data-filter="pets"]').click()
  await expect(page).toHaveURL(/q=voice\+note&filter=pets/u)
  await page.reload()
  // A secondary topic from the link opens “More filters”.
  await expect(page.locator('.more-filters')).toHaveAttribute('open', '')
  await expect(page.locator('#query')).toHaveValue('voice note')
  await expect(page.locator('.tile:visible')).toHaveCount(2)
  await page.locator('#random').click()
  await expect(page.locator('#source')).toHaveText(/Zero|Noah/u)
  await page.locator('#message').fill('A / B')
  const first = await page.locator('#caption').textContent()
  await page.locator('#message').press('ArrowLeft')
  await expect(page.locator('#caption')).toHaveText(first ?? '')
  await page.locator('#next').click()
  await expect(page.locator('#question')).toHaveText('A / B')
  await page.locator('#restore').click()
  await expect(page.locator('#question')).not.toHaveText('A / B')
  await page.keyboard.press('Escape')
  await page.locator('#clear').click()
  await page.locator('[data-filter="new"]').click()
  await expect(page.locator('.tile:visible')).toHaveCount(30)
  await expect(page.locator('#gallery-label')).toHaveText('Lo último de Zero')
  await page.locator('.discover summary').click()
  await page.locator('.discover a').filter({ hasText: 'Zero' }).click()
  await expect(page.locator('.tile')).toHaveCount(61)
  await page.locator('[hreflang="en"]:visible').click()
  await expect(page).toHaveURL('/en/characters/zero/')
})

test('switching language keeps the search and topic', async ({ page }) => {
  await page.goto('/')
  await page.locator('#query').fill('voice note')
  await page.locator('.more-filters > summary').click()
  await page.locator('[data-filter="pets"]').click()
  await page.locator('[hreflang="en"]:visible').click()
  await expect(page).toHaveURL('/en/?q=voice+note&filter=pets')
  await expect(page.locator('#query')).toHaveValue('voice note')
  await expect(page.locator('[data-filter="pets"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.tile:visible')).toHaveCount(2)
})

test('character pages link the pack downloads, including La manada for the dogs', async ({ page }) => {
  await page.goto('/characters/noah/')
  const downloads = page.locator('.detail a[download$=".wastickers"]')
  await expect(downloads).toHaveCount(2)
  await expect(page.locator('.detail a[download="noah.wastickers"]')).toHaveAttribute(
    'href',
    '/downloads/noah.wastickers'
  )
  await expect(page.locator('.detail a[download="la-manada.wastickers"]')).toHaveText(/Descargar pack · La manada/u)
  await page.goto('/en/characters/emma/')
  await expect(downloads).toHaveCount(1)
  await expect(page.locator('.detail a[download="la-manada.wastickers"]')).toHaveText(/Download pack · La manada/u)
})

test('the six Zero packs stay grouped on the home row and the character page', async ({ page }) => {
  const zero = ['zero', 'zero-extra', 'zero-memes', 'con-zero', 'zero-sin-contexto', 'la-quincena'].map(
    id => `${id}.wastickers`
  )
  const files = (selector: string) =>
    page.locator(selector).evaluateAll(links => links.map(link => link.getAttribute('download')))
  await page.goto('/')
  expect((await files('#packs .pack a[download$=".wastickers"]')).slice(0, 6)).toEqual(zero)
  await Array.fromAsync(['/characters/zero/', '/en/characters/zero/'], async path => {
    await page.goto(path)
    expect(await files('.detail a[download$=".wastickers"]')).toEqual(zero)
    await expect(page.locator('.tile')).toHaveCount(61)
  })
})

test('recent stickers follow the same visual and keyboard order and restore the gallery order', async ({
  browserName,
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('santi020k.stickers.recent.v1', JSON.stringify(['aleja-holaaa', 'santi-que-mas-pues']))
  })
  await page.goto('/en/')
  const ids = () => page.locator('.wall > .tile').evaluateAll(tiles => tiles.map(tile => tile.getAttribute('data-id')))
  const original = await ids()
  expect(original.indexOf('santi-que-mas-pues')).toBeLessThan(original.indexOf('aleja-holaaa'))
  await page.locator('[data-filter="recent"]').click()
  const visible = page.locator('.tile:visible')
  await expect(visible).toHaveCount(2)
  await expect(page.locator('#gallery-label')).toHaveText('Recent')
  await expect(visible.first()).toHaveAttribute('data-id', 'aleja-holaaa')
  const [first, second] = await visible.evaluateAll(tiles => tiles.map(tile => tile.getBoundingClientRect()))
  expect(first && second && (first.top < second.top || first.left < second.left)).toBe(true)
  await visible.first().locator('a').focus()
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  await page.keyboard.press(tab)
  await page.keyboard.press(tab)
  await expect(page.locator('[data-id="santi-que-mas-pues"] a')).toBeFocused()
  await page.locator('[data-filter="all"]').click()
  expect(await ids()).toEqual(original)
})

test('saved collections reopen after removing a favorite and confirm before replacing a matching name', async ({
  page
}) => {
  await page.goto('/')
  const ids = ['santi-que-mas-pues', 'aleja-holaaa', 'zero-te-escucho']
  await Array.fromAsync(ids, id => page.locator(`[data-id="${id}"] .heart`).click())
  await page.locator('.saved').click()
  await page.locator('#collections summary').click()
  await expect(page.locator('#collections-summary')).toHaveText('3 elegidos · de 3 a 30')
  await page.locator('#collections-name').fill('Papá')
  await page.locator('#collections-save').click()
  await expect(page.locator('#collections-status')).toHaveText(/Guardaste «Papá»/u)
  await page.locator('[data-id="santi-que-mas-pues"] .heart').click()
  await expect(page.locator('#collections-picker input')).toHaveCount(2)
  await page.locator('#collections-saved').selectOption('Papá')
  await page.locator('#collections-open').click()
  await expect(page.locator('#collections-picker input:checked')).toHaveCount(3)
  await expect(page.locator('#collections-export')).toBeEnabled()
  await expect(page.locator('#liked-total')).toHaveText('2')
  await page.locator('#collections-name').fill('Papa')
  await page.locator('#collections-save').click()
  await expect(page.locator('#collections-status')).toHaveText(/Ya tenés «Papá»/u)
  await expect(page.locator('#collections-save')).toHaveText('Reemplazar colección')
  await expect(page.locator('#collections-saved option[value="Papá"]')).toHaveCount(1)
  await page.locator('#collections-save').click()
  await expect(page.locator('#collections-status')).toHaveText(/Actualizaste «Papa»/u)
  await expect(page.locator('#collections-saved option')).toHaveText(['Elegí una colección', 'Papa (3)'])
  await expect(page.locator('#collections-save')).toHaveText('Guardar colección')
})

test('the daily sticker shares an original file and appears in recent activity', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      canShare: { value: () => true },
      share: {
        value: ({ files }: ShareData) => {
          const file = files?.[0]
          if (file) document.body.dataset.shared = [file.name, file.type, file.size].join('/')
          return Promise.resolve()
        }
      }
    })
  })
  await page.goto('/en/')
  await page.locator('#daily').click()
  const file = await page.locator('#save').getAttribute('download')
  await page.locator('#share').click()
  await expect(page.locator('body')).toHaveAttribute('data-shared', /\.webp\/image\/webp\/[1-9]\d+/u)
  await page.goto('/')
  await page.locator('[data-filter="recent"]').click()
  await expect(page.locator('.tile:visible a')).toHaveAttribute('download', file ?? '')
  await page.locator('#daily').click()
  await expect(page.locator('#save')).toHaveAttribute('download', file ?? '')
})

test('save a collection and export the exact selected images with a tray icon', async ({ page, request }) => {
  await page.goto('/en/')
  const ids = ['santi-que-mas-pues', 'aleja-holaaa', 'zero-te-escucho']
  await Array.fromAsync(ids, id => page.locator(`[data-id="${id}"] .heart`).click())
  await page.locator('.tile[data-retired] .heart').first().click()
  await page.locator('.saved').click()
  await page.locator('#collections summary').click()
  await expect(page.locator('#collections-picker input:disabled')).toHaveCount(1)
  await page.locator('#collections-name').fill('Friends')
  await page.locator('#collections-save').click()
  await Array.fromAsync(ids, id => page.locator(`[data-id="${id}"] .heart`).click())
  await expect(page.locator('#collections-picker input')).toHaveCount(1)
  await page.goto('/#favorites')
  await page.locator('#collections summary').click()
  await page.locator('#collections-none').click()
  await expect(page.locator('#collections-export')).toBeDisabled()
  await page.locator('#collections-saved').selectOption('Friends')
  await page.locator('#collections-open').click()
  await expect(page.locator('#collections-picker input:checked')).toHaveCount(3)
  const pending = page.waitForEvent('download')
  await page.locator('#collections-export').click()
  const download = await pending
  expect(download.suggestedFilename()).toBe('santi020k-friends.wastickers')
  const files = unzipSync(await readFile(await download.path()))
  expect(strFromU8(files['title.txt'] ?? new Uint8Array())).toContain('Friends')
  expect(await sharp(files['cover.png']).metadata()).toMatchObject({ width: 96, height: 96, format: 'png' })
  await Promise.all(
    ids.map(async (id, index) => {
      const source = await request.get(`/stickers/${id}.webp`)
      expect(files[`00${index + 1}.webp`]).toEqual(new Uint8Array(await source.body()))
    })
  )
})
