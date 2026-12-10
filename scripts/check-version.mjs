#!/usr/bin/env node
/**
 * Checks that the version is recorded consistently everywhere.
 *
 *   node scripts/check-version.mjs                 # files only
 *   node scripts/check-version.mjs --tag v1.0.0    # also require this tag
 *
 * CI runs this, and `npm run release` keeps the files in step. See docs/VERSIONING.md.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

const read = (file) => readFileSync(path.join(root, file), 'utf8')
const pkg = JSON.parse(read('package.json'))
const lock = JSON.parse(read('package-lock.json'))
const changelog = read('CHANGELOG.md')
const versionFile = read('VERSION').trim()
const problems = []

if (!SEMVER.test(pkg.version)) {
  problems.push(`package.json version “${pkg.version}” is not valid SemVer`)
}
if (versionFile !== pkg.version) {
  problems.push(`VERSION says “${versionFile}” but package.json says “${pkg.version}”`)
}
if (lock.version !== pkg.version) {
  problems.push(`package-lock.json version “${lock.version}” does not match “${pkg.version}”`)
}
const lockRoot = lock.packages?.['']?.version
if (lockRoot !== undefined && lockRoot !== pkg.version) {
  problems.push(`package-lock.json packages[""].version “${lockRoot}” does not match “${pkg.version}”`)
}
if (!changelog.includes(`## [${pkg.version}]`)) {
  problems.push(`CHANGELOG.md has no “## [${pkg.version}]” heading`)
}

const tagIndex = process.argv.indexOf('--tag')
const tag = tagIndex >= 0 ? process.argv[tagIndex + 1] : process.env.GITHUB_REF_NAME?.startsWith('v') ? process.env.GITHUB_REF_NAME : undefined
if (tag !== undefined) {
  if (!tag) problems.push('--tag needs a value, for example --tag v1.0.0')
  else if (tag.replace(/^v/, '') !== pkg.version) {
    problems.push(`tag “${tag}” does not match package.json version “${pkg.version}”`)
  }
}

if (problems.length) {
  console.error('Version check failed:')
  for (const problem of problems) console.error(`  ✗ ${problem}`)
  console.error('\nRun `npm run release -- <major|minor|patch|x.y.z>` to update the files together.')
  process.exit(1)
}

console.log(`Version check passed: v${pkg.version}${tag ? ` (tag ${tag})` : ''}`)
