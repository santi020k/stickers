import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import sharp from 'sharp'
import { doodles } from '../src/lib/doodles.ts'

const ink = '#211f25'
const left = 72
const column = 500
const art = { x: 540, y: 142, scale: 1.65 }
const covers = [
  { x: 566, y: 180, angle: -6 },
  { x: 866, y: 164, angle: 6 }
]
const coverSize = 306

/** Use the largest size that shows the whole name in two lines without splitting a word. */
export function fitName(name, wrap) {
  for (let size = 128; size >= 48; size -= 4) {
    const type = { size, weight: 800, letterSpacing: size * -0.048 }
    const lines = wrap(name, { ...type, maximumLines: 2, maximumWidth: column, balance: !name.includes(' - ') })
    if (lines[1]?.startsWith('- ')) continue
    if (lines.join(' ') === name) return { ...type, lines }
  }
  throw new Error(`"${name}" does not fit the social card. Shorten the pack name or widen the text column.`)
}

async function coverImage({ archive, index }) {
  const bytes = unzipSync(await readFile(archive))[`${String(index + 1).padStart(3, '0')}.webp`]
  if (!bytes) throw new Error(`Missing cover ${index + 1} in ${archive}`)
  // The SVG renderer embeds PNG and JPEG, not WebP.
  const png = await sharp(bytes).png().toBuffer()
  return `data:image/png;base64,${png.toString('base64')}`
}

/** The pack's page header as a card, with the same colors, doodles and two cover stickers. */
export async function renderPackCard({ data, escape: attribute, height, text, width, wrap }) {
  const { archive, color, domain, cover, paper, pencil, summary, title } = data
  const doodle = doodles[color]
  if (!doodle) throw new Error(`Missing doodles for ${color}`)
  const { lines, ...type } = fitName(title, wrap)
  const leading = type.size * 1.02
  const block = lines.length * leading
  const top = 334 - block / 2 + type.size * 0.78
  const footer = height - 62
  const images = await Promise.all(cover.map(index => coverImage({ archive, index })))

  return `
    <defs>
      <pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="1.8" fill="${attribute(pencil)}"/></pattern>
      <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.6"/><stop offset="0.85" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <mask id="dots-fade"><rect width="${width}" height="${height}" fill="url(#fade)"/></mask>
      <filter id="lift" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="9" stdDeviation="0" flood-color="#20191b" flood-opacity="0.15"/><feDropShadow dx="0" dy="7" stdDeviation="8" flood-color="#29182f" flood-opacity="0.12"/></filter>
    </defs>
    <rect width="${width}" height="${height}" fill="${attribute(paper)}"/>
    <rect width="${width}" height="${height}" fill="url(#dots)" opacity="0.21" mask="url(#dots-fade)"/>
    <g transform="translate(${art.x} ${art.y}) scale(${art.scale})" fill="none" stroke="${attribute(pencil)}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" opacity="0.9">
      <path d="${attribute(doodle.lines)}"/>
      ${doodle.glints.map(path => `<path d="${attribute(path)}" fill="#fff" stroke-width="2.75"/>`).join('')}
      ${doodle.stamp ? `<path d="${attribute(doodle.stamp.path)}" transform="${attribute(doodle.stamp.transform)}" fill="${attribute(pencil)}" stroke="none"/>` : ''}
    </g>
    ${covers
      .map(
        ({ x, y, angle }, index) =>
          `<image href="${images[index]}" x="${x}" y="${y}" width="${coverSize}" height="${coverSize}" transform="rotate(${angle} ${x + coverSize / 2} ${y + coverSize / 2})" filter="url(#lift)"/>`
      )
      .join('')}
    <g transform="translate(${left} 62) scale(1.03)">${data.logo}</g>
    ${text('Stickers', { x: left + 80, y: 111, size: 46, weight: 800, letterSpacing: -3, color: ink })}
    <g transform="rotate(-5 ${left + 262} 118)">${text('by santi020k', { code: true, x: left + 256, y: 122, size: 34, weight: 700, letterSpacing: -1, color: ink })}</g>
    ${lines.map((line, index) => text(line, { ...type, x: left - type.size * 0.04, y: top + index * leading, color: ink })).join('')}
    ${text(summary, { x: left, y: footer, size: 34, weight: 700, letterSpacing: -0.7, color: ink })}
    ${text(domain, { x: width - left, y: footer, align: 'right', size: 29, weight: 700, letterSpacing: -0.4, color: ink })}`
}
