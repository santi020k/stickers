import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import sharp from 'sharp'

test.use({ reducedMotion: 'reduce' })

test('conversation search, filters and personal preview text survive navigation as intended', async ({ page }) => {
  await page.goto('/')
  await page.locator('#query').fill('voice note')
  await expect(page.locator('.tile:visible')).toHaveCount(4)
  await page.locator('[data-filter="pets"]').click()
  await expect(page).toHaveURL(/q=voice\+note&filter=pets/u)
  await page.reload()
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
  await expect(page.locator('.tile:visible')).toHaveCount(18)
  await page.locator('.discover summary').click()
  await page.locator('.discover a').filter({ hasText: 'Zero' }).click()
  await expect(page.locator('.tile')).toHaveCount(31)
  await page.locator('[hreflang="en"]:visible').click()
  await expect(page).toHaveURL('/en/characters/zero/')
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
