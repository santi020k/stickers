import { execFileSync } from 'node:child_process'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'

const destinations = [
  /chat\.whatsapp\.com\/[\da-z_-]+/iu,
  /wa\.me\/[\da-z_/?=&%+-]+/iu,
  /whatsapp\.com\/(?:invite|channel)\/[\da-z_-]+/iu,
  /whatsapp\.com\/send\?[^\s"'<>]*phone=/iu,
  /whatsapp:(?:\/\/)?(?:chat|send)\?[^\s"'<>]*(?:code|phone)=/iu
]

export function containsPrivateInvite(content) {
  // Resolve nested URL, JavaScript and HTML escapes without logging private links.
  let text = content
  for (let pass = 0; pass < 3; pass++) {
    const decoded = text
      .replace(/\\\//gu, '/')
      .replace(/\\u([\da-f]{4})|\\x([\da-f]{2})|%([\da-f]{2})/giu, (_, unicode, hex, byte) =>
        String.fromCharCode(Number.parseInt(unicode ?? hex ?? byte, 16))
      )
      .replace(/&#(x[\da-f]+|\d+);?/giu, (match, entity) => {
        const code = /^x/iu.test(entity) ? Number.parseInt(entity.slice(1), 16) : Number.parseInt(entity, 10)
        return code <= 0x10ffff ? String.fromCodePoint(code) : match
      })
      .replace(/&sol;/giu, '/')
      .replace(/&colon;/giu, ':')
      .replace(/&period;/giu, '.')
      .replace(/&amp;/giu, '&')
    if (decoded === text) break
    text = decoded
  }

  return destinations.some(pattern => pattern.test(text))
}

export function containsPrivateLink(file, data) {
  if (file.endsWith('.wastickers')) {
    const metadata = unzipSync(data, { filter: entry => entry.name.endsWith('.txt') })
    if (Object.values(metadata).some(value => containsPrivateInvite(strFromU8(value)))) return true
  }

  return containsPrivateInvite(data.toString('utf8'))
}

if (import.meta.main) {
  const source = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8'
  })
  const files = new Set(source.split('\0').filter(Boolean))
  if (!process.argv.includes('--source-only')) {
    for (const file of readdirSync('dist', { recursive: true })) files.add(join('dist', file))
  }

  const findings = []
  let checked = 0
  for (const file of files) {
    // Skip deleted source files and never follow symlinks outside this checkout.
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue
    if (containsPrivateLink(file, readFileSync(file))) findings.push(file)
    checked++
  }

  if (findings.length) {
    console.error('Private WhatsApp links found in these files', findings)
    process.exitCode = 1
  } else {
    console.log(`Privacy check passed for ${checked} files.`)
  }
}
