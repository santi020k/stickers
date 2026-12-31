import { expect, test } from '@playwright/test'
import { home, packs, route } from '../src/lib/catalog'
import { copy } from '../src/lib/copy'
import { packUpdate } from '../src/lib/updates'

for (const lang of ['es', 'en'] as const) {
  const t = copy[lang]
  test(`${lang} latest additions respect pack order, search and retirement`, async ({ page }) => {
    await page.goto(home(lang))
    const added = page.locator('[data-filter="added"]')
    const more = page.locator('.more-filters > summary')
    await more.click()
    await added.click()
    await expect(added).toHaveAttribute('aria-pressed', 'true')
    const visible = page.locator('.tile:visible')
    await expect(visible).toHaveCount(30)
    await expect(page.locator('[data-pack="Zero sin contexto"]:visible')).toHaveCount(15)
    await expect(page.locator('[data-pack="La quincena"]:visible')).toHaveCount(15)
    await page.locator('#query').fill('Modo dev')
    await expect(visible).toHaveCount(0)
    await page.locator('#reset').click()
    const pack = packs.find(item => item.id === 'modo-aleja')
    if (!pack) throw new Error('Missing Modo Aleja')
    await page.goto(route(lang, pack))
    await expect(page.locator('.pack-update')).toContainText(t.updated)
    await expect(page.locator('time')).toHaveAttribute('datetime', '2026-12-27')
    // “More filters” opens from the keyboard and keeps the topic inside it reachable.
    const panel = page.locator('.more-filters')
    await expect(panel).not.toHaveAttribute('open')
    await expect(added).toBeHidden()
    await more.focus()
    await expect(more).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(panel).toHaveAttribute('open')
    await expect(added).toBeVisible()
    await expect(added).toHaveAttribute('aria-pressed', 'false')
    await added.focus()
    await expect(added).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(added).toHaveAttribute('aria-pressed', 'true')
    await expect(added).toBeFocused()
    await expect(visible).toHaveCount(20)
    await expect(page.locator('#gallery-label')).toHaveText(t.added)
    await expect(visible.first()).toHaveAttribute('data-id', 'aleja-otra-monster')
    await expect(visible.last()).toHaveAttribute('data-id', 'aleja-estoy-ocupada')
    await visible.first().locator('a').click()
    await expect(page.locator('#position')).toHaveText('1 / 20')
  })

  test(`${lang} shares the selected link and handles cancellation and failure`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', {
        value: ({ url }: ShareData) => {
          const root = document.documentElement
          root.dataset.shared = url ?? ''
          if (root.dataset.failure) return Promise.reject(new DOMException('Unavailable', root.dataset.failure))
          return Promise.resolve()
        }
      })
    })
    await page.goto(home(lang))
    await page.locator('.tile a').first().click()
    const share = page.getByRole('button', { name: t.shareLink, exact: true })
    await page.keyboard.press('ArrowRight')
    await share.click()
    const id = await page.locator('.tile').nth(1).getAttribute('data-id')
    await expect(page.locator('html')).toHaveAttribute('data-shared', `${page.url()}s/${id}/`)
    await Array.fromAsync(['AbortError', 'NotAllowedError'], async failure => {
      await page.evaluate(name => {
        document.documentElement.dataset.failure = name
      }, failure)
      await share.click()
      await expect(page.locator('#feedback')).toHaveText(failure === 'AbortError' ? '' : `${page.url()}s/${id}/`)
    })
    await page.keyboard.press('Escape')
    await expect(page.locator('#preview')).not.toBeVisible()
  })
}

test('pack update dates and boundaries match the active archives', () => {
  for (const pack of packs) {
    const update = packUpdate(pack)
    if (pack.deprecated) expect(update).toBeUndefined()
    else {
      expect(update?.stickers.at(-1)?.id).toBe(pack.stickers.at(-1)?.id)
      expect(update?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/u)
    }
  }
})
