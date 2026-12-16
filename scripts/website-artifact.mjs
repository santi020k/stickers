import { hash } from 'node:crypto'
import { appendFileSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

// Pass the digest between jobs separately from the downloaded files. A retry keeps
// the same run ID and revision, even when the deployment attempt number changes.
function websiteDigest(directory, revision, runId) {
  if (!/^[a-f0-9]{40}$/u.test(revision ?? '') || !/^[1-9]\d*$/u.test(runId ?? '')) {
    throw new Error('Missing Git revision or workflow run ID.')
  }
  if (!lstatSync(directory).isDirectory()) throw new Error('Expected a website directory.')

  const files = []
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue
    if (!entry.isFile()) throw new Error(`Unsupported website entry ${entry.name}`)

    files.push(relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
  }
  for (const required of ['index.html', 'en/index.html', 'catalog.json']) {
    if (!files.includes(required)) throw new Error(`Missing website file ${required}`)
  }

  const manifest = files.sort().map(path => [path, hash('sha256', readFileSync(join(directory, path)))])
  return hash('sha256', JSON.stringify([revision, runId, manifest]))
}

const digest = websiteDigest('dist', process.env.GITHUB_SHA, process.env.GITHUB_RUN_ID)
switch (process.argv[2]) {
  case 'create':
    appendFileSync(process.env.GITHUB_OUTPUT, `digest=${digest}\n`)
    break
  case 'verify':
    if (digest !== process.env.WEBSITE_BUILD_DIGEST) {
      throw new Error('Website does not match the qualified build, revision and workflow run.')
    }
    break
  default:
    throw new Error('Expected create or verify.')
}
