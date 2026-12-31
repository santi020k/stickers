import { expect, type Page, test } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

const dailyFile = async (page: Page) => {
  await page.locator('#daily').click()
  const file = await page.locator('#save').getAttribute('download')
  await page.keyboard.press('Escape')
  return file
}

test('the daily sticker follows the UTC day, matches in both languages and does not repeat', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-03-01T00:05:00Z'))
  await page.goto('/')
  const early = await dailyFile(page)
  await page.clock.setFixedTime(new Date('2026-03-01T23:55:00Z'))
  expect(await dailyFile(page)).toBe(early)
  await page.goto('/en/')
  expect(await dailyFile(page)).toBe(early)
  const files = new Set<string | null>()
  await Array.fromAsync({ length: 12 }, async (_, index) => {
    await page.clock.setFixedTime(new Date(Date.UTC(2026, 2, index + 1, 12)))
    files.add(await dailyFile(page))
  })
  expect(files.size).toBe(12)
  expect(files.has(null)).toBe(false)
})

test('emoji shortcuts search, update the URL and toggle from the keyboard', async ({ page }) => {
  await page.goto('/')
  await page.locator('.more-filters > summary').click()
  const total = await page.locator('.tile').count()
  const laugh = page.getByRole('button', { name: 'Buscar risa' })
  await laugh.click()
  await expect(page.locator('#query')).toHaveValue('😂')
  await expect(page).toHaveURL(/q=%F0%9F%98%82/u)
  await expect(laugh).toHaveAttribute('aria-pressed', 'true')
  const found = await page.locator('.tile:visible').count()
  expect(found).toBeGreaterThan(0)
  expect(found).toBeLessThan(total)
  await expect(page.locator('[hreflang="en"]:visible')).toHaveAttribute('href', /q=%F0%9F%98%82/u)
  await laugh.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#query')).toHaveValue('')
  await expect(laugh).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.tile:visible')).toHaveCount(total)
  await page.goto('/en/')
  await page.locator('.more-filters > summary').click()
  await expect(page.getByRole('button', { name: 'Search for laughter' })).toBeVisible()
})

test('a copied image joins Recent, and Recent can be cleared', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { write: () => Promise.resolve() } })
  })
  await page.goto('/en/#sticker-zero-te-escucho')
  await page.getByRole('button', { name: 'Copy image' }).click()
  await expect(page.locator('#feedback')).toHaveText('Image copied!')
  await page.keyboard.press('Escape')
  const recent = page.locator('[data-filter="recent"]')
  await recent.click()
  await expect(page.locator('.tile:visible')).toHaveCount(1)
  await expect(page.locator('.tile:visible')).toHaveAttribute('data-id', 'zero-te-escucho')
  await page.locator('#clear-recent').click()
  await expect(page.locator('.tile:visible')).toHaveCount(0)
  await expect(page.locator('#clear-recent')).toBeHidden()
  await expect(recent).toBeFocused()
  await expect(page.locator('#search-status')).toHaveText('Recent stickers cleared.')
  expect(await page.evaluate(() => localStorage.getItem('santi020k.stickers.recent.v1'))).toBeNull()
})

test('search results are announced once typing pauses, without repeats', async ({ page }) => {
  await page.goto('/en/')
  const status = page.locator('#search-status')
  await expect(status).toHaveAttribute('aria-live', 'polite')
  await expect(page.locator('.count')).not.toHaveAttribute('aria-live')
  await page.evaluate(() => {
    const output = document.querySelector('#search-status')
    if (!output) return
    document.body.dataset.announcements = '0'
    new MutationObserver(() => {
      document.body.dataset.announcements = String(Number(document.body.dataset.announcements) + 1)
    }).observe(output, { childList: true, characterData: true, subtree: true })
  })
  const query = page.locator('#query')
  await query.click()
  await expect(query).toBeFocused()
  await query.pressSequentially('voice note', { delay: 40 })
  await expect(query).toHaveValue('voice note')
  await expect(status).toHaveText('4 stickers')
  await expect(page.locator('body')).toHaveAttribute('data-announcements', '1')
  await page.locator('#query').press('Space')
  await page.waitForTimeout(900)
  await expect(page.locator('body')).toHaveAttribute('data-announcements', '1')
  await page.locator('#query').fill('volcano bicycle')
  await expect(status).toHaveText('No matching stickers')
  await page.goto('/')
  await page.locator('#query').fill('volcano bicycle')
  await expect(page.locator('#search-status')).toHaveText('No encontramos ese sticker')
})

test('the pack draft survives a refresh and language switch without replacing shared links', async ({ page }) => {
  const ids = ['santi-que-mas-pues', 'aleja-holaaa', 'zero-te-escucho', 'noah-buen-dia']
  const order = () =>
    page
      .locator('#collections-order [data-value]')
      .evaluateAll(items => items.map(item => item.getAttribute('data-value')))
  const cover = page.locator('#collections-order [data-cover][aria-pressed="true"]')
  await page.goto('/en/')
  await Array.fromAsync(ids, id => page.locator(`[data-id="${id}"] .heart`).click())
  await page.locator('.saved').click()
  await page.locator('#collections summary').click()
  await page.locator('#collections-picker input[value="noah-buen-dia"]').uncheck()
  const before = await order()
  await page
    .locator('#collections-order')
    .getByRole('button', { name: /^Move .+ up$/u })
    .nth(1)
    .click()
  await expect.poll(order).not.toEqual(before)
  const arranged = await order()
  await page.locator('#collections-order [data-cover]').nth(2).click()
  const coverId = await cover.getAttribute('data-cover')
  await page.locator('#collections-name').fill('Road trip')

  await page.reload()
  await page.locator('#collections summary').click()
  await expect(page.locator('#collections-name')).toHaveValue('Road trip')
  await expect(page.locator('#collections-picker input:checked')).toHaveCount(3)
  expect(await order()).toEqual(arranged)
  await expect(cover).toHaveAttribute('data-cover', coverId ?? '')

  await page.locator('[hreflang="es"]:visible').click()
  await expect(page).toHaveURL('/#favorites')
  await page.locator('#collections summary').click()
  await expect(page.locator('#collections-name')).toHaveValue('Road trip')
  expect(await order()).toEqual(arranged)

  await page.goto('/#collection=zero-listo,zero-te-escucho,aleja-holaaa&cover=aleja-holaaa')
  await expect(page.locator('#collections-name')).toHaveValue('')
  expect(await order()).toEqual(['zero-listo', 'zero-te-escucho', 'aleja-holaaa'])
  await expect(page.locator('[hreflang="en"]:visible')).not.toHaveAttribute('href', /Road/u)
  await expect(page.locator('#liked-total')).toHaveText('4')

  await page.goto('/en/#favorites')
  await page.reload()
  await page.locator('#collections summary').click()
  await expect(page.locator('#collections-name')).toHaveValue('Road trip')
  expect(await order()).toEqual(arranged)
  await expect(page.locator('#liked-total')).toHaveText('4')
})
