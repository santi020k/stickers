import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { inspectSite } from '@santi020k/og/inspect'
import config from '../og.audit.config.mjs'

const { directory, manifest, siteUrl } = config

// Keep the public URLs for canonical and social checks, but serve only the current build.
const types = new Map(
  Object.entries({
    '.html': 'text/html',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain',
    '.webmanifest': 'application/manifest+json',
    '.xml': 'application/xml'
  })
)

async function fetcher({ origin, pathname }) {
  if (origin !== siteUrl) throw new Error(`Unexpected metadata origin: ${origin}`)
  const file = pathname.endsWith('/') ? `${pathname}index.html` : pathname
  try {
    const body = await readFile(`${directory}${file}`)
    return new Response(body, { headers: { 'content-type': types.get(extname(file)) ?? 'application/octet-stream' } })
  } catch (error) {
    if (error.code === 'ENOENT') return new Response(null, { status: 404 })
    throw error
  }
}

const { checks, failures, pages, summary } = await inspectSite(siteUrl, {
  fetcher,
  sitemap: true,
  limit: 10_000
})
const inspected = new Set(pages.map(page => new URL(page.finalUrl).pathname))
for (const path of Object.keys(manifest.routes)) {
  if (!inspected.has(path)) {
    console.error('Missing from sitemap inspection:', path)
    process.exitCode = 1
  }
}
for (const { url, error } of failures) console.error(url, error)
function report(path, results) {
  for (const { code, message, status } of results) {
    if (status !== 'pass') console.error(path, code, message)
  }
}
for (const page of pages) report(page.finalUrl, page.checks)
report(siteUrl, checks)
console.log(`Inspected ${pages.length} pages: ${summary.warning} warnings, ${summary.error} errors.`)
if (summary.warning || summary.error) process.exitCode = 1
