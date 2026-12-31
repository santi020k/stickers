import { expect, test } from '@playwright/test'
import { all, home, packs } from '../src/lib/catalog'
import { copy } from '../src/lib/copy'
import { type Group, groupFilter, groups, pickFilter, picks, type ReactionPick, stickerCount } from '../src/lib/groups'

test('every pack belongs to exactly one group and the retired packs stay together', () => {
  expect(groups.map(group => group.id)).toEqual(['zero', 'manada', 'aleja', 'santi', 'code', 'culto', 'classic'])
  const members = groups.flatMap(group => group.packs.map(pack => pack.id))
  expect(members.toSorted()).toEqual(packs.map(pack => pack.id).toSorted())
  expect(new Set(members).size).toBe(packs.length)
  const classic = groups.find(group => group.retired)
  expect(classic?.packs.map(pack => pack.id)).toEqual(['modo-santi', 'modo-dev'])
  expect(groups.filter(group => group.retired)).toHaveLength(1)
})

test('reaction picks use distinct active stickers from several packs', () => {
  const active = new Map(
    packs.filter(pack => !pack.deprecated).flatMap(pack => pack.stickers.map(sticker => [sticker.id, pack.id] as const))
  )
  expect(picks.map(pick => pick.id)).toEqual(['chisme', 'tired', 'love', 'sarcasm', 'daily', 'party'])
  for (const pick of picks) {
    expect(new Set(pick.stickers).size, pick.id).toBe(pick.stickers.length)
    expect(pick.stickers.length, pick.id).toBeGreaterThanOrEqual(12)
    expect(
      pick.stickers.every(id => active.has(id)),
      pick.id
    ).toBe(true)
    expect(new Set(pick.stickers.map(id => active.get(id))).size, pick.id).toBeGreaterThanOrEqual(4)
  }
})

for (const lang of ['es', 'en'] as const) {
  const t = copy[lang]
  const byId = (id: string) => {
    const group = groups.find(item => item.id === id)
    if (!group) throw new Error(`Missing group ${id}`)
    return group
  }
  const pickById = (id: string) => {
    const pick = picks.find(item => item.id === id)
    if (!pick) throw new Error(`Missing pick ${id}`)
    return pick
  }
  const inGroup = (group: Group, pick: ReactionPick) =>
    group.packs.flatMap(pack => pack.stickers.map(sticker => sticker.id)).filter(id => pick.stickers.includes(id))

  test(`${lang} groups open their packs and filter the gallery`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(home(lang))
    const results = page.locator('.tile:visible')
    await expect(page.locator('.groups > details')).toHaveCount(groups.length)
    await expect(page.locator('.groups > details[open]')).toHaveCount(0)
    await expect(page.locator('.pack').first()).toBeHidden()

    const zero = byId('zero')
    const zeroPanel = page.locator(`#${groupFilter(zero)}`)
    await zeroPanel.locator('summary').focus()
    await page.keyboard.press('Enter')
    await expect(zeroPanel).toHaveAttribute('open', '')
    await expect(zeroPanel.locator('.pack:visible')).toHaveCount(zero.packs.length)
    await expect(page).toHaveURL(`${home(lang)}?filter=${groupFilter(zero)}`)
    await expect(results).toHaveCount(stickerCount(zero))
    await expect(page.locator('#gallery-label')).toHaveText(zero[lang])

    // Opening another group replaces the first one.
    const manada = byId('manada')
    const manadaPanel = page.locator(`#${groupFilter(manada)}`)
    await manadaPanel.locator('summary').click()
    await expect(zeroPanel).not.toHaveAttribute('open')
    await expect(results).toHaveCount(stickerCount(manada))
    await manadaPanel
      .getByRole('button', { name: t.groupShow.replace('{count}', String(stickerCount(manada))) })
      .click()
    await expect(page.locator('#gallery')).toBeFocused()
    await expect(page.locator('#gallery')).toBeInViewport()

    // “All” clears the collection and closes the group.
    await page.locator('[data-filter="all"]').click()
    await expect(manadaPanel).not.toHaveAttribute('open')
    await expect(results).toHaveCount(all.length)
    await expect(page.locator('#gallery-label')).toHaveText(t.all)

    const classic = byId('classic')
    const classicPanel = page.locator(`#${groupFilter(classic)}`)
    await classicPanel.locator('summary').click()
    await expect(classicPanel).toContainText(t.groupRetired)
    await expect(results).toHaveCount(stickerCount(classic))
    await expect(page.locator('.tile[data-retired]:visible')).toHaveCount(stickerCount(classic))
    await classicPanel.locator('summary').click()
    await expect(results).toHaveCount(all.length)
    await expect(page).toHaveURL(home(lang))
  })

  test(`${lang} a shared group link opens the group and its stickers`, async ({ page }) => {
    const aleja = byId('aleja')
    await page.goto(`${home(lang)}?filter=${groupFilter(aleja)}`)
    await expect(page.locator(`#${groupFilter(aleja)}`)).toHaveAttribute('open', '')
    await expect(page.locator('.tile:visible')).toHaveCount(stickerCount(aleja))
    await expect(page.locator('.languages a:not([aria-current])')).toHaveAttribute(
      'href',
      `${home(lang === 'es' ? 'en' : 'es')}?filter=${groupFilter(aleja)}`
    )
  })

  test(`${lang} reaction picks filter hand-picked stickers across packs`, async ({ page }) => {
    await page.goto(home(lang))
    const results = page.locator('.tile:visible')
    // The six reactions lead the filters; the other topics wait under “More filters”.
    const primary = page.getByRole('group', { name: t.filter })
    await expect(primary.locator('.pick')).toHaveCount(picks.length)
    await expect(primary.locator('[data-filter="pets"]')).toHaveCount(0)
    await expect(page.locator('.more-filters')).not.toHaveAttribute('open')
    await expect(page.locator('[data-filter="pets"]')).toBeHidden()
    await Array.fromAsync(picks, async pick => {
      const button = page.locator(`[data-filter="${pickFilter(pick)}"]`)
      await button.click()
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      await expect(button).toHaveAccessibleName(`${pick[lang]} (${pick.stickers.length})`)
      await expect(results).toHaveCount(pick.stickers.length)
      await expect(page.locator('.tile[data-retired]:visible')).toHaveCount(0)
      await expect(page.locator('#gallery-label')).toHaveText(pick[lang])
    })
    // The last pick stays active and combines with a search.
    const party = picks.find(pick => pick.id === 'party')
    await expect(page).toHaveURL(`${home(lang)}?filter=pick-party`)
    await page.getByRole('searchbox').fill('Zero')
    await expect(results).toHaveCount(
      (party?.stickers ?? []).filter(id => id.startsWith('zero-') || id.startsWith('quincena-')).length
    )
    // Pressing the active reaction again removes it.
    await page.locator('[data-filter="pick-party"]').click()
    await expect(page.locator('[data-filter="pick-party"]')).toHaveAttribute('aria-pressed', 'false')
    await expect(page).toHaveURL(`${home(lang)}?q=Zero`)
  })

  test(`${lang} a collection and a reaction combine and come off one at a time`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(home(lang))
    const results = page.locator('.tile:visible')
    const heading = page.locator('#gallery-label')
    const chips = page.getByRole('group', { name: t.activeFilters })
    const remove = (name: string) => chips.getByRole('button', { name: t.removeFilter.replace('{name}', name) })
    const zero = byId('zero')
    const zeroPanel = page.locator(`#${groupFilter(zero)}`)
    const chisme = pickById('chisme')
    const both = inGroup(zero, chisme)
    expect(both.length).toBeGreaterThan(0)

    await zeroPanel.locator('summary').click()
    await page.locator(`[data-filter="${pickFilter(chisme)}"]`).click()
    await expect(zeroPanel).toHaveAttribute('open', '')
    await expect(page.locator(`[data-filter="${pickFilter(chisme)}"]`)).toHaveAccessibleName(
      `${chisme[lang]} (${both.length})`
    )
    await expect(results).toHaveCount(both.length)
    await expect(heading).toHaveText(`${zero[lang]} · ${chisme[lang]}`)
    await expect(page.locator('.count')).toHaveText(String(both.length))
    await expect(page).toHaveURL(`${home(lang)}?filter=${groupFilter(zero)}&filter=${pickFilter(chisme)}`)
    await expect(page.locator('.languages a:not([aria-current])')).toHaveAttribute(
      'href',
      `${home(lang === 'es' ? 'en' : 'es')}?filter=${groupFilter(zero)}&filter=${pickFilter(chisme)}`
    )
    await expect(page.locator('[data-filter="all"]')).toHaveAttribute('aria-pressed', 'false')

    // Removing the reaction keeps the collection, and focus stays on the remaining chip.
    await remove(chisme[lang]).click()
    await expect(results).toHaveCount(stickerCount(zero))
    await expect(heading).toHaveText(zero[lang])
    await expect(remove(zero[lang])).toBeFocused()

    // Removing the collection keeps the reaction and closes the group.
    await page.locator(`[data-filter="${pickFilter(chisme)}"]`).click()
    await remove(zero[lang]).focus()
    await page.keyboard.press('Enter')
    await expect(zeroPanel).not.toHaveAttribute('open')
    await expect(results).toHaveCount(chisme.stickers.length)
    await expect(heading).toHaveText(chisme[lang])
    await expect(page).toHaveURL(`${home(lang)}?filter=${pickFilter(chisme)}`)

    // A secondary topic combines too, and the last chip returns focus to “All”.
    await zeroPanel.locator('summary').click()
    await expect(heading).toHaveText(`${zero[lang]} · ${chisme[lang]}`)
    await page.locator('.more-filters > summary').click()
    await page.locator('[data-filter="pets"]').click()
    await expect(heading).toHaveText(`${zero[lang]} · ${t.moods[2]}`)
    await remove(zero[lang]).click()
    await remove(t.moods[2] ?? '').click()
    await expect(page.locator('[data-filter="all"]')).toBeFocused()
    await expect(chips).toBeHidden()
    await expect(results).toHaveCount(all.length)
    await expect(heading).toHaveText(t.all)
    await expect(page).toHaveURL(home(lang))
  })

  test(`${lang} a combined link opens both filters and resets from the empty state`, async ({ page }) => {
    const aleja = byId('aleja')
    const love = pickById('love')
    await page.goto(`${home(lang)}?filter=${groupFilter(aleja)}&filter=${pickFilter(love)}`)
    await expect(page.locator(`#${groupFilter(aleja)}`)).toHaveAttribute('open', '')
    await expect(page.locator(`[data-filter="${pickFilter(love)}"]`)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.tile:visible')).toHaveCount(inGroup(aleja, love).length)
    await expect(page.locator('#gallery-label')).toHaveText(`${aleja[lang]} · ${love[lang]}`)

    // Latest from Zero has nothing from Aleja, so the empty state offers a reset.
    await page.locator('[data-filter="new"]').click()
    await expect(page.locator('#gallery-label')).toHaveText(`${aleja[lang]} · ${t.newItems}`)
    await expect(page.locator('#empty')).toBeVisible()
    await page.getByRole('button', { name: t.reset }).click()
    await expect(page.locator('.tile:visible')).toHaveCount(all.length)
    await expect(page.locator(`#${groupFilter(aleja)}`)).not.toHaveAttribute('open')
    await expect(page).toHaveURL(home(lang))
  })
}
