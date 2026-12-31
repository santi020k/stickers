import { expect, test } from '@playwright/test'
import sharp from 'sharp'

for (const lang of ['es', 'en']) {
  const home = lang === 'en' ? '/en/' : '/'
  const sticker = 'zero-te-escucho'
  const path = `${home}s/${sticker}/`
  const caption = lang === 'en' ? 'I’m listening' : 'Te escucho'

  test(`${lang} sticker links open the original in the gallery`, async ({ page }) => {
    await page.goto(path)
    await expect(page).toHaveURL(`${home}#sticker-${sticker}`)
    await expect(page.locator('#caption')).toHaveText(caption)
    await expect(page.locator('#preview')).toBeVisible()
  })

  test(`${lang} app manifest starts in the chosen language with install icons`, async ({ page, request }) => {
    await page.goto(home)
    const manifest = `${home}manifest.webmanifest`
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', manifest)
    const response = await request.get(manifest)
    expect(await response.json()).toMatchObject({
      id: '/',
      scope: '/',
      lang,
      display: 'standalone',
      start_url: home,
      icons: [192, 512].map(size => ({ src: `/icons/${size}.png`, sizes: `${size}x${size}` }))
    })
    await Promise.all(
      [192, 512].map(async size => {
        const icon = await request.get(`/icons/${size}.png`)
        expect(await sharp(await icon.body()).metadata()).toMatchObject({ format: 'png', width: size, height: size })
      })
    )
  })

  test(`${lang} share page exposes the sticker card and a direct download`, async ({ browser, request, baseURL }) => {
    const page = await browser.newPage({ javaScriptEnabled: false, baseURL: baseURL ?? '' })
    await page.goto(path)
    await expect(page.getByRole('heading')).toHaveText(caption)
    await expect(page.locator('a[download]')).toHaveAttribute('href', `/stickers/${sticker}.webp`)
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', caption)
    const image = await page.locator('meta[property="og:image"]').getAttribute('content')
    expect(new URL(image ?? '').pathname).toBe(`${home}social/${sticker}.jpg`)
    const card = await request.get(`${home}social/${sticker}.jpg`)
    expect(await sharp(await card.body()).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 })
    await page.close()
  })
}
