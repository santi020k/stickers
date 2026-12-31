import { expect, test } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

test('copy sends just a transparent 512px PNG and leaves a download after rejection', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        write: async (items: ClipboardItem[]) => {
          if (document.body.dataset.copied) throw new Error('Access denied')
          const item = items.at(0)
          if (!item) throw new Error('Missing image')
          const file = await item.getType('image/png')
          const image = await createImageBitmap(file)
          const canvas = document.createElement('canvas')
          const context = canvas.getContext('2d')
          context?.drawImage(image, 0, 0)
          const alpha = context?.getImageData(0, 0, 1, 1).data[3]
          document.body.dataset.copied = [
            items.length,
            item.types.join(','),
            file.type,
            image.width,
            image.height,
            alpha
          ].join(' ')
          image.close()
        }
      }
    })
  })
  await page.goto('/en/#sticker-zero-te-escucho')
  await page.locator('#message').fill('A question')
  const copy = page.getByRole('button', { name: 'Copy image' })
  await copy.click()
  await expect(page.locator('#feedback')).toHaveText('Image copied!')
  await expect(page.locator('body')).toHaveAttribute('data-copied', '1 image/png image/png 512 512 0')
  await copy.click()
  await expect(page.locator('#feedback')).toContainText('Try downloading')
  await expect(page.locator('#save')).toHaveAttribute(
    'href',
    new URL('/stickers/zero-te-escucho.webp', page.url()).href
  )
})

test('copy link and download remain when image copying is unsupported', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.goto('/#sticker-zero-te-escucho')
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.locator('#copy-image')).toBeHidden()
  await expect(page.locator('#copy')).toBeVisible()
  await expect(page.locator('#save')).toBeVisible()
})

test('offline favorites survive a disconnected reload and language switch, then clear on request', async ({
  context,
  page
}) => {
  const stored = () =>
    page.evaluate(async () => {
      const cache = await caches.open('stickers-offline-v1')
      return (await cache.keys()).map(key => new URL(key.url).pathname).filter(path => path.startsWith('/stickers/'))
    })
  await page.goto('/en/')
  await page.locator('[data-id="zero-te-escucho"] .heart').click()
  await page.locator('.saved').click()
  const toggle = page.getByRole('switch')
  await expect(toggle).not.toBeChecked()
  expect(await page.evaluate(() => caches.has('stickers-offline-v1'))).toBe(false)
  await toggle.check()
  await expect(page.locator('#offline-status')).toHaveText('Ready to use offline.')
  expect(await stored()).toEqual(['/stickers/zero-te-escucho.webp'])
  await page.locator('#exit-favorites').click()
  const heart = page.locator('[data-id="noah-buen-dia"] .heart')
  await heart.click()
  await expect.poll(stored).toHaveLength(2)
  await heart.click()
  await expect.poll(stored).toEqual(['/stickers/zero-te-escucho.webp'])
  await page.locator('.saved').click()
  await expect(page).toHaveURL('/en/#favorites')

  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.tile:visible')).toHaveCount(1)
  await page.locator('[hreflang="es"]:visible').click()
  await expect(page).toHaveURL('/#favorites')
  await expect(page.locator('.tile:visible')).toHaveCount(1)
  await page.locator('.tile:visible a').click()
  await expect(page.locator('#picture img')).toHaveJSProperty('naturalWidth', 512)
  await expect(page.locator('#caption')).toHaveText('Te escucho')
  await page.keyboard.press('Escape')
  await context.setOffline(false)
  await toggle.uncheck()
  await expect(page.locator('#offline-status')).toHaveText('Se borraron las copias sin conexión.')
  expect(await page.evaluate(() => caches.has('stickers-offline-v1'))).toBe(false)
  await expect(page.locator('.tile:visible')).toHaveCount(1)
})

test('offline pack export works after browsing and opening a pack page', async ({ page, context }) => {
  await page.goto('/en/')
  await page.locator('html.ready').waitFor()
  // Simulate a long session before loading the on-demand pack exporter.
  await page.evaluate(async () => {
    const image = '/thumbs/192/zero-listo.webp'
    await Array.fromAsync({ length: 10 }, () => Promise.all(Array.from({ length: 26 }, () => fetch(image))))
  })
  await Array.fromAsync(['zero-listo', 'zero-te-escucho', 'aleja-holaaa'], id =>
    page.locator(`[data-id="${id}"] .heart`).click()
  )
  await page.locator('.saved').click()
  await page.getByRole('switch').check()
  await expect(page.locator('#offline-status')).toHaveText('Ready to use offline.')
  await page.goto('/en/packs/zero/')
  await page.locator('[data-id="zero-que"] .heart').click()
  await expect.poll(() => page.evaluate(async () => Boolean(await caches.match('/stickers/zero-que.webp')))).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading')).toHaveText('This page needs a connection')
  await page.getByRole('link', { name: 'Open my favorites' }).click()
  await expect(page).toHaveURL('/en/#favorites')
  await expect(page.locator('.tile:visible')).toHaveCount(4)
  await page.locator('#collections summary').click()
  await page.locator('#collections-share').click()
  await expect(page.locator('#collections-qr img')).toBeVisible()
  await page.locator('#collections-export').click()
  await expect(page.locator('#collections-status')).toContainText('Done')
})
