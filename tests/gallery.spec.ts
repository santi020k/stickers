import { readFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'
import { unzipSync } from 'fflate'
import stickerMaker from '../src/data/sticker-maker.json' with { type: 'json' }
import { all, home, imageUrl, packs, packUrl, route, thumbnailSizes } from '../src/lib/catalog'
import { copy } from '../src/lib/copy'
import { groupOf } from '../src/lib/groups'

const published: Readonly<Record<string, string | undefined>> = stickerMaker

/** Pack cards live inside their home page group, which opens with or without scripts. */
async function openGroup(page: Page, pack: (typeof packs)[number]) {
  const group = groupOf(pack)
  if (!group) throw new Error(`Missing group for ${pack.id}`)
  await page.locator(`#group-${group.id} > summary`).click()
}

async function expectExternalTabs(page: Page) {
  const external = 'a[href^="https://"]'
  const newTab = '[target="_blank"][rel~="noopener"][rel~="noreferrer"]'
  await expect(page.locator(`.stores ${external}, footer ${external}`)).toHaveCount(4)
  await expect(page.locator(`${external}:not(${newTab})`)).toHaveCount(0)
  await expect(page.locator(`a[target]:not(${external})`)).toHaveCount(0)
}

// Limit concurrent requests to the preview server and preserve archive indices across batches.
async function checkFiles<T>(items: readonly T[], check: (item: T, index: number) => Promise<void>) {
  const size = 8
  const offsets = Array.from({ length: Math.ceil(items.length / size) }, (_, i) => i * size)
  await Array.fromAsync(offsets, start =>
    Promise.all(items.slice(start, start + size).map((item, index) => check(item, start + index)))
  )
}

/** WCAG contrast between an element's text and its own opaque background. */
function contrast(element: Element) {
  const { backgroundColor, color } = getComputedStyle(element)
  const [text = 0, background = 0] = [color, backgroundColor].map(value => {
    const [red = 0, green = 0, blue = 0, alpha = 1] = (value.match(/[\d.]+/gu) ?? []).map(Number)
    if (alpha < 1) throw new Error(`Expected an opaque color, found ${value}`)
    const [r = 0, g = 0, b = 0] = [red, green, blue].map(channel => {
      const share = channel / 255
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  })
  return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05)
}

for (const lang of ['es', 'en'] as const) {
  const t = copy[lang]
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${lang} skip link is readable with focus in the ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.goto(home(lang))
      const skip = page.getByRole('link', { name: t.skip, exact: true })
      await skip.focus()
      await expect(skip).toBeInViewport({ ratio: 1 })
      expect(await skip.evaluate(contrast)).toBeGreaterThanOrEqual(4.5)
    })
  }

  test(`${lang} gallery shows every pack without errors`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(home(lang))
    await expectExternalTabs(page)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(page.locator('.tile')).toHaveCount(all.length)
    await expect(page.locator('.ui-icon:empty')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(t.heading)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(errors).toEqual([])
  })
  for (const pack of packs) {
    test(`${lang} gallery links to ${pack.name} and its individual files`, async ({ page, request }) => {
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(home(lang))
      await openGroup(page, pack)
      await expect(page.getByRole('link', { name: `${t.open} · ${pack.name}`, exact: true })).toHaveAttribute(
        'href',
        route(lang, pack)
      )
      const install = page.getByRole('link', {
        name: `${published[pack.id] ? t.install : t.help} · ${pack.name}`,
        exact: true
      })
      await expect(install).toHaveAttribute('href', published[pack.id] ?? `${route(lang, pack)}#guide`)
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('link', { name: `${t.download} · ${pack.name}`, exact: true }).click()
      ])
      const bytes = await readFile(await download.path())
      expect(bytes.equals(await readFile(`public${packUrl(pack)}`))).toBe(true)
      const files = unzipSync(bytes)
      await checkFiles(pack.stickers, async (sticker, index) => {
        const response = await request.get(imageUrl(sticker.id))
        expect(response.status()).toBe(200)
        const image = files[`${String(index + 1).padStart(3, '0')}.webp`]
        expect(image && (await response.body()).equals(image)).toBe(true)
      })
      expect(errors).toEqual([])
    })
  }
  test(`${lang} opening Sticker Maker leaves the gallery in the original tab`, async ({ context, page }) => {
    await page.goto(home(lang))
    await page.locator('#group-zero > summary').click()
    const install = page.locator('.install-pack[href^="https://"]').first()
    const destination = await install.getAttribute('href')
    if (!destination) throw new Error('Missing published pack URL')
    await expect(install).toHaveAccessibleDescription(t.newTab)
    await context.route(destination, intercept =>
      intercept.fulfill({ contentType: 'text/html', body: 'Sticker Maker' })
    )
    const [tab] = await Promise.all([context.waitForEvent('page'), install.click()])
    await expect(tab).toHaveURL(destination)
    await expect(tab.locator('body')).toHaveText('Sticker Maker')
    expect(await tab.evaluate(() => window.opener === null)).toBe(true)
    await tab.close()
    await expect(page).toHaveURL(`${home(lang)}?filter=group-zero`)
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
    await expect(dialog.locator('#night .ui-icon')).toHaveAttribute('data-ui-living-state', '1')
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => undefined } })
    })
    await dialog.getByRole('button', { name: t.copyLink }).click()
    await expect(dialog.locator('#feedback')).toHaveText(t.copied)
    const copyIcon = dialog.locator('#copy .ui-icon')
    await expect(copyIcon).toHaveAttribute('data-ui-living-state', 'copied')
    await page.keyboard.press('ArrowLeft')
    await expect(copyIcon).toHaveAttribute('data-ui-living-state', 'idle')
    await expect(dialog.locator('#position')).toHaveText(`${all.length} / ${all.length}`)
    await dialog.getByRole('button', { name: t.next }).click()
    await expect(dialog.locator('#picture img')).toHaveAttribute('src', '/stickers/santi-que-mas-pues.webp')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('link', { name: t.save }).click()
    ])
    expect(download.suggestedFilename()).toBe('santi020k-santi-que-mas-pues.webp')
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    await page.goto(`${home(lang)}#sticker-tengo-otra-idea`)
    await expect(dialog.locator('#picture img')).toHaveAttribute('src', '/stickers/tengo-otra-idea.webp')
    await expect(dialog.locator('#question')).not.toBeEmpty()
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
    await dialog.getByRole('button', { name: t.copyLink }).click()
    await expect(dialog.locator('#feedback')).toHaveText(new URL('s/tengo-otra-idea/', page.url()).href)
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
    await page.locator('.more-filters > summary').click()
    await page.locator('[data-filter="plans"]').click()
    await expect(page.locator('#empty')).toBeVisible()
    await page.getByRole('button', { name: t.reset }).click()
    await expect(matches).toHaveCount(all.length)
    await page.locator('[data-filter="meme"]').click()
    await expect(page.locator('[data-pack="El Culto - Memes del parche"]:visible')).toHaveCount(9)
    await expect(page.locator('[data-pack="Memes de Zero"]:visible')).toHaveCount(6)
    await expect(page.locator('[data-pack="Más Zero"]:visible, [data-pack="Con Zero"]:visible')).toHaveCount(0)
    await expect(page.locator('[data-pack="Zero sin contexto"]:visible')).toHaveCount(3)
    await expect(page.locator('[data-pack="La quincena"]:visible')).toHaveCount(0)
    await page.locator('[data-filter="all"]').click()
    await input.fill('idea')
    await expect(page.locator('[data-id="tengo-otra-idea"]')).toBeVisible()
    await input.fill('popcorn')
    await expect(matches).toHaveCount(2)
    await expect(page.locator('[data-id="yo-viendo-el-chisme"]')).toBeVisible()
    await expect(page.locator('[data-id="zero-palomitas"]')).toBeVisible()
    await page.locator('#clear').click()
    await expect(matches).toHaveCount(all.length)
  })
  test(`${lang} finds Santi020k packs and filters developer reactions`, async ({ page }) => {
    await page.goto(home(lang))
    const search = page.getByRole('searchbox')
    const results = page.locator('.tile:visible')
    await search.fill('Santi al dia')
    await expect(page.locator('[data-pack="Santi al día"]:visible')).toHaveCount(15)
    await search.fill(lang === 'es' ? 'parce' : 'dude')
    await expect(page.locator('[data-id="santi-parce"]')).toBeVisible()
    await search.fill('Santi020k')
    await expect(results).toHaveCount(254)
    await page.getByText(t.moreFilters, { exact: true }).click()
    await page.getByRole('button', { name: 'Dev', exact: true }).click()
    await expect(page.locator('#gallery-label')).toHaveText('Dev')
    await expect(results).toHaveCount(39)
    await expect(page.locator('[data-pack="Zero"]:visible')).toHaveCount(3)
    await expect(page.locator('[data-pack="Modo apps"]:visible')).toHaveCount(2)
    await expect(page.locator('[data-pack="Modo CI"]:visible')).toHaveCount(13)
    await expect(page.locator('[data-pack="Modo dev"]:visible')).toHaveCount(21)
    await search.fill('cache')
    await expect(results).toHaveCount(1)
    await expect(results).toHaveAttribute('data-id', 'era-la-cache')
    await results.locator('.sticker').click()
    const preview = page.getByRole('dialog')
    await expect(preview.locator('#source')).toHaveText('Modo dev')
    await expect(preview.locator('#next')).toBeDisabled()
    await preview.locator('#source').click()
    await expect(page).toHaveURL(`${home(lang)}packs/modo-dev/`)
    await expect(page.locator('.tile')).toHaveCount(21)
  })
  for (const pack of [
    {
      name: 'Modo apps',
      id: 'modo-apps',
      projects: [
        ['Lumen UI', 'lumen', 5],
        ['PostLens', 'postlens', 4],
        ['Between Contractions', 'between', 4],
        ['RoadScore', 'roadscore', 4]
      ]
    },
    {
      name: 'Modo CI',
      id: 'modo-ci',
      projects: [
        ['Astro Doctor', 'astro-doctor', 4],
        ['Pawl', 'pawl', 4],
        ['Quality', 'quality', 5]
      ]
    }
  ] as const) {
    for (const [name, prefix, count] of pack.projects) {
      test(`${lang} finds every ${pack.name} sticker for ${name}`, async ({ page }) => {
        await page.goto(home(lang))
        await page.getByRole('searchbox').fill(name)
        await expect(page.locator('.tile:visible')).toHaveCount(count)
        await expect(page.locator(`[data-pack="${pack.name}"][data-id^="${prefix}-"]:visible`)).toHaveCount(count)
      })
    }
    test(`${lang} opens a shared ${pack.name} reaction`, async ({ page }) => {
      const [name, , count] = pack.projects.at(-1) ?? pack.projects[0]
      await page.goto(home(lang))
      const results = page.locator('.tile:visible')
      await page.getByRole('searchbox').fill(name)
      await expect(results).toHaveCount(count)
      const id = await results.first().getAttribute('data-id')
      await page.goto(`${home(lang)}#sticker-${id}`)
      const preview = page.getByRole('dialog')
      await expect(preview.locator('#save')).toHaveAttribute('download', `santi020k-${id}.webp`)
      await preview.locator('#source').click()
      await expect(page).toHaveURL(`${home(lang)}packs/${pack.id}/`)
      await expect(page.locator('.detail .primary')).toHaveAttribute('href', `/downloads/${pack.id}.wastickers`)
    })
  }
  test(`${lang} distinguishes Aleja’s solo pack from the family reactions`, async ({ page }) => {
    await page.goto(home(lang))
    const search = page.getByRole('searchbox')
    const results = page.locator('.tile:visible')
    const baby = lang === 'es' ? 'bebé' : 'baby'
    await search.fill(baby)
    await expect(results).toHaveCount(19)
    await expect(page.locator('[data-pack="Modo apps"]:visible')).toHaveCount(1)
    await expect(page.locator('[data-pack="Con Aleja"]:visible')).toHaveCount(2)
    await expect(page.locator('[data-pack="Modo papá"]:visible')).toHaveCount(16)
    await expect(page.locator('[data-id="cambio-de-panal"]:visible')).toHaveCount(0)
    await expect(page.locator('[data-id="necesito-refuerzos"]:visible')).toHaveCount(0)
    await search.fill('Aleja')
    await expect(results).toHaveCount(54)
    await Array.fromAsync(
      [
        ['Modo Aleja', 28],
        ['Con Aleja', 26]
      ] as const,
      async ([name, count]) => {
        await search.fill(name)
        await expect(results).toHaveCount(count)
        await expect(page.locator(`[data-pack="${name}"]:visible`)).toHaveCount(count)
      }
    )
    await search.fill(`Aleja ${baby}`)
    await expect(results).toHaveCount(2)
    await expect(page.locator('[data-pack="Con Aleja"]:visible')).toHaveCount(2)
    await search.fill('modo papa')
    await expect(results).toHaveCount(26)
    await expect(page.locator('[data-pack="Modo papá"]:visible')).toHaveCount(26)
    await search.fill(`modo papa ${baby}`)
    await expect(results).toHaveCount(16)
    await page.locator('[data-id="somos-dos"] .sticker').click()
    await expect(page.locator('#source')).toHaveAttribute('href', `${home(lang)}packs/modo-papa/`)
    await expect(page.locator('#save')).toHaveAttribute('download', 'santi020k-somos-dos.webp')
  })
  test(`${lang} finds the mascot, all three dogs and their shared reactions`, async ({ page }) => {
    await page.goto(home(lang))
    const search = page.getByRole('searchbox')
    const results = page.locator('.tile:visible')
    await page.locator('.more-filters > summary').click()
    await page.locator('[data-filter="pets"]').click()
    await expect(results).toHaveCount(87)
    await expect(page.locator('#gallery-label')).toHaveText(t.moods[2] ?? '')
    await search.fill('Zero')
    await expect(results).toHaveCount(61)
    await Array.fromAsync(
      [
        ['Zero', 13],
        ['Más Zero', 6],
        ['Memes de Zero', 6],
        ['Con Zero', 6],
        ['Zero sin contexto', 15],
        ['La quincena', 15]
      ] as const,
      async ([name, count]) => {
        await expect(page.locator(`[data-pack="${name}"]:visible`)).toHaveCount(count)
      }
    )
    await search.fill('404')
    await expect(results).toHaveAttribute('data-id', 'zero-no-aparece')
    await Array.fromAsync(
      [
        ['Two Buttons', 'zero-cual-pulso'],
        ['Stonks', 'zero-puro-negocio'],
        ['Disaster Girl', 'zero-se-armo'],
        ['Math Lady', 'zero-no-me-cuadra'],
        ['Chloe', 'zero-te-juzgo'],
        ['Roll Safe', 'zero-roll-safe'],
        [lang === 'es' ? 'arepa' : 'umbrella', lang === 'es' ? 'zero-que-rico' : 'zero-que-aguacero'],
        [lang === 'es' ? 'susurro' : 'whisper', 'zero-entre-nos'],
        [lang === 'es' ? 'cartón' : 'cardboard', 'zero-caja'],
        ['Nequi', 'quincena-nequi'],
        [lang === 'es' ? 'alcancía' : 'piggy bank', 'quincena-ahorro']
      ] as const,
      async ([term, id]) => {
        await search.fill(term)
        await expect(results).toHaveCount(1)
        await expect(results).toHaveAttribute('data-id', id)
      }
    )
    await Array.fromAsync(['Noah', 'Emma', 'Kloeh'], async name => {
      await search.fill(name)
      await expect(results).toHaveCount(name === 'Noah' ? 20 : 7)
      await expect(page.locator(`[data-pack="La manada"][data-id^="${name.toLowerCase()}-"]:visible`)).toHaveCount(3)
      await expect(page.locator('[data-id^="manada-"]:visible')).toHaveCount(4)
    })
    await search.fill('Emma comida')
    await page.locator('[data-id="emma-dijeron-comida"] .sticker').click()
    await expect(page.locator('#source')).toHaveText('La manada')
    await expect(page.locator('#save')).toHaveAttribute('download', 'santi020k-emma-dijeron-comida.webp')
  })
  test(`${lang} opens Noah’s solo collection from a matching reaction`, async ({ page }) => {
    await page.goto(home(lang))
    await page.getByRole('searchbox').fill(lang === 'es' ? 'Noah empanada' : 'Noah snack')
    const result = page.locator('.tile:visible')
    await expect(result).toHaveAttribute('data-id', 'noah-y-mi-parte')
    await result.locator('.sticker').click()
    await expect(page.locator('#save')).toHaveAttribute('download', 'santi020k-noah-y-mi-parte.webp')
    await page.locator('#source').click()
    await expect(page).toHaveURL(`${home(lang)}packs/noah/`)
    await expect(page.locator('.tile')).toHaveCount(13)
    await expect(page.locator('.tile[data-pack="Noah"][data-id^="noah-"]')).toHaveCount(13)
  })
  test(`${lang} back to top returns to the content without covering hearts`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(home(lang))
    const button = page.locator('.to-top')
    await expect(button).toHaveAttribute('data-state', 'hidden')
    await expect(button).toBeHidden()
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2))
    const top = page.getByRole('button', { name: t.backToTop })
    await expect(top).toBeVisible()
    const overlaps = await page.evaluate(() => {
      const own = document.querySelector('.to-top')?.getBoundingClientRect()
      if (!own) return -1
      return [...document.querySelectorAll('.tile .heart')].filter(heart => {
        const box = heart.getBoundingClientRect()
        return box.left < own.right && own.left < box.right && box.top < own.bottom && own.top < box.bottom
      }).length
    })
    expect(overlaps).toBe(0)
    await top.focus()
    await page.keyboard.press('Enter')
    // Reduced motion jumps straight to the top instead of scrolling smoothly.
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await expect(page.locator('main')).toBeFocused()
    await expect(button).toHaveAttribute('data-state', 'hidden')
    await expect(button).toBeHidden()
  })
  for (const pack of packs) {
    test(`${lang} ${pack.name} installation guide${pack.extra ? ' and add-on' : ''}`, async ({ page }) => {
      await page.goto(route(lang, pack))
      await expectExternalTabs(page)
      await expect(page.locator('h1')).toHaveText(pack.name)
      await expect(page.locator('.tile')).toHaveCount(pack.stickers.length)
      await expect(page.locator('.languages a:not([aria-current])')).toHaveAttribute(
        'href',
        route(lang === 'es' ? 'en' : 'es', pack)
      )
      await expect(page.locator('.detail .primary')).toHaveAttribute('href', packUrl(pack))
      const install = page.locator('.detail .actions .install-pack')
      await expect(install).toHaveAccessibleName(published[pack.id] ? t.install : t.help)
      await expect(install).toHaveAttribute('href', published[pack.id] ?? '#guide')
      await page.locator('nav .guide-link').click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toContainText('Sticker Maker Studio')
      await expect(dialog).toContainText('Android')
      await expect(dialog.locator(`[download="${pack.id}.wastickers"]`)).toHaveAttribute('href', packUrl(pack))
      if (pack.extra) {
        await expect(dialog.getByRole('link', { name: `${t.extra} · ${pack.extra.name}` })).toHaveAttribute(
          'href',
          `/downloads/${pack.extra.file}`
        )
      }
      await dialog.getByRole('button', { name: t.close }).click()
      await expect(dialog).not.toBeVisible()
      if (pack.extra) {
        await expect(page.locator('.addition')).toContainText(pack.extra.name)
        const extra = page.locator('.addition .install-pack')
        await expect(extra).toHaveAccessibleName(
          published[pack.extra.file.replace('.wastickers', '')] ? t.installExtra : t.help
        )
        await expect(extra).toHaveAttribute('href', published[pack.extra.file.replace('.wastickers', '')] ?? '#guide')
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('link', { name: t.extra }).click()
        ])
        expect(download.suggestedFilename()).toBe(pack.extra.file)
      }
    })
  }

  test(`${lang} install leads to the chosen pack even before Sticker Maker approval`, async ({ page }) => {
    const pack = packs.find(item => !published[item.id])
    if (!pack) return
    await page.goto(home(lang))
    await openGroup(page, pack)
    await page
      .getByRole('link', { name: `${published[pack.id] ? t.install : t.help} · ${pack.name}`, exact: true })
      .click()
    await expect(page).toHaveURL(`${route(lang, pack)}#guide`)
    const guide = page.locator('#install')
    await expect(guide).toBeVisible()
    await expect(guide.getByRole('button', { name: t.close })).toBeInViewport()
    await expect(guide.locator(`a[download="${pack.id}.wastickers"]`)).toHaveAttribute('href', packUrl(pack))
    // The fallback must not send people back to the button that brought them here.
    await expect(guide.locator('#guide-manual')).toHaveText(pack.name)
    await expect(guide).not.toContainText(t.directText)
    await guide.getByRole('button', { name: t.close }).click()
    await page.locator('.detail .actions .install-pack').click()
    await expect(guide).toBeVisible()
  })

  test(`${lang} guide separates Sticker Maker from the manual file and answers common problems`, async ({ page }) => {
    const pack = packs.find(item => published[item.id])
    if (!pack) throw new Error('Expected at least one pack on Sticker Maker')
    await page.goto(route(lang, pack))
    await page.locator('nav .guide-link').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: t.directTitle })).toBeVisible()
    await expect(dialog.getByRole('heading', { name: t.manualTitle })).toBeVisible()
    await expect(dialog).toContainText(t.directText)
    await expect(dialog.locator('[aria-labelledby="guide-direct"] a')).toHaveAttribute('href', published[pack.id] ?? '')
    await expect(dialog.getByRole('heading', { name: t.troubleTitle })).toBeVisible()
    const topics = [
      [t.iphoneTitle, t.iphoneText],
      [t.androidTitle, t.androidText],
      [t.updateTitle, t.updateText]
    ] as const
    await Array.fromAsync(topics, async ([title, text]) => {
      const summary = dialog.locator('.troubleshooting summary', { hasText: title })
      await expect(dialog.getByText(text)).toBeHidden()
      await summary.focus()
      await page.keyboard.press('Enter')
      await expect(dialog.getByText(text)).toBeVisible()
    })
  })

  test(`${lang} footer explains usage and privacy on request`, async ({ page }) => {
    await page.goto(home(lang))
    const trust = page.locator('footer #trust')
    const summary = trust.locator('summary')
    await expect(summary).toHaveText(t.trustTitle)
    await expect(trust.getByText(t.trustFavorites)).toBeHidden()
    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(trust.getByText(t.trustUse)).toBeVisible()
    await expect(trust.getByText(t.trustFavorites)).toBeVisible()
    await expect(trust.getByText(t.trustRemoval)).toBeVisible()
    await expect(trust.locator('li')).toHaveCount(4)
    const analytics = await trust.locator('li').nth(2).textContent()
    expect([t.trustAnalytics, t.trustNoAnalytics]).toContain(analytics?.trim())
    await expect(trust.locator('a')).toHaveCount(0)
  })
}

test('the missing page speaks both languages and links to each gallery', async ({ page }) => {
  const response = await page.goto('/this-sticker-does-not-exist/')
  expect(response?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.es.notFoundTitle)
  await expect(page.locator('main')).toContainText(copy.es.notFoundText)
  await expect(page.locator('main [lang="en"]').first()).toContainText(copy.en.notFoundTitle)
  await expect(page.getByRole('link', { name: copy.es.notFoundBack })).toHaveAttribute('href', '/')
  await expect(page.getByRole('link', { name: copy.en.notFoundBack })).toHaveAttribute('href', '/en/')
})

for (const size of thumbnailSizes) {
  test(`every sticker has a small ${size}px copy`, async ({ request }) => {
    await checkFiles(all, async sticker => {
      const response = await request.get(`/thumbs/${size}/${sticker.id}.webp`)
      expect(response.status()).toBe(200)
      expect(response.headers()['content-type']).toBe('image/webp')
      expect((await response.body()).length).toBeLessThan(50000)
    })
  })
}

test('the gallery shows small copies and opens the original sticker', async ({ page }) => {
  await page.goto('/')
  const image = page.locator('.sticker img').first()
  await expect(image).toHaveJSProperty('complete', true)
  expect(await image.evaluate((el: HTMLImageElement) => el.currentSrc)).toMatch(
    /\/thumbs\/(?:192|384)\/santi-que-mas-pues\.webp$/u
  )
  // Pack covers wait inside their closed group and load once it opens.
  const lastCover = page.locator('.pack').last().locator('img').first()
  await expect(lastCover).toHaveAttribute('loading', 'lazy')
  await expect(lastCover).toBeHidden()
  await page.locator('#group-classic > summary').click()
  await lastCover.scrollIntoViewIfNeeded()
  await expect.poll(() => lastCover.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  await page.locator('#group-classic > summary').click()
  await expect(image).toBeVisible()
  await page.locator('.sticker').first().click()
  await expect(page.locator('#picture img')).toHaveJSProperty('naturalWidth', 512)
})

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
  await expectExternalTabs(page)
  await expect(page.locator('.pack .round')).toHaveCount(packs.length)
  await expect(page.locator('.pack .install-pack')).toHaveCount(packs.length)
  await expect(page.locator('.sticker[download]')).toHaveCount(all.length)
  await expect(page.locator('#guide')).toBeVisible()
  await expect(page.locator('#guide .troubleshooting summary')).toHaveCount(3)
  await page.locator('#guide .troubleshooting summary').first().click()
  await expect(page.getByText(copy.es.iphoneText)).toBeVisible()
  await page.locator('#trust summary').click()
  await expect(page.getByText(copy.es.trustFavorites)).toBeVisible()
  await expect(page.locator('.interactive:visible')).toHaveCount(0)
  const pack = packs.find(item => !published[item.id])
  await expect(page.locator('.groups > details')).toHaveCount(7)
  if (pack) {
    await openGroup(page, pack)
    await page.getByRole('link', { name: `${copy.es.help} · ${pack.name}`, exact: true }).click()
    await expect(page).toHaveURL(`${route('es', pack)}#guide`)
    await expect(page.locator(`#guide a[download="${pack.id}.wastickers"]`)).toHaveAttribute('href', packUrl(pack))
  }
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
