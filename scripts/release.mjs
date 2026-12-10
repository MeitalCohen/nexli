#!/usr/bin/env node
/**
 * Cuts a release: bumps package.json, package-lock.json, VERSION and CHANGELOG, commits
 * them and creates the annotated git tag.
 *
 *   npm run release -- patch          # 1.0.0 → 1.0.1
 *   npm run release -- minor          # 1.0.0 → 1.1.0
 *   npm run release -- major          # 1.0.0 → 2.0.0
 *   npm run release -- 1.2.0          # an explicit version
 *
 * Flags: --dry-run (print, change nothing), --no-tag, --allow-dirty.
 * Pushing is left to you: `git push --follow-tags`.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const allowDirty = args.includes('--allow-dirty')
const noTag = args.includes('--no-tag')
const requested = args.find((arg) => !arg.startsWith('-'))

function usage(message) {
  if (message) console.error(`${message}\n`)
  console.error('Usage: npm run release -- <major|minor|patch|x.y.z> [--dry-run] [--no-tag] [--allow-dirty]')
  process.exit(1)
}

if (!requested) usage()

const file = (name) => path.join(root, name)
const read = (name) => readFileSync(file(name), 'utf8')
const readJson = (name) => JSON.parse(read(name))

const pkg = readJson('package.json')
const current = pkg.version
if (!SEMVER.test(current)) usage(`Current package.json version “${current}” is not valid SemVer.`)

function nextVersion(input, from) {
  if (['major', 'minor', 'patch'].includes(input)) {
    const parts = from.split('-')[0].split('.').map(Number)
    let [major, minor, patch] = parts
    if (input === 'major') {
      major += 1
      minor = 0
      patch = 0
    } else if (input === 'minor') {
      minor += 1
      patch = 0
    } else {
      patch += 1
    }
    return `${major}.${minor}.${patch}`
  }
  if (!SEMVER.test(input)) usage(`“${input}” is not a version, and not major, minor or patch.`)
  return input
}

const next = nextVersion(requested, current)
if (next === current) usage(`The version is already ${current}.`)
const tag = `v${next}`
const today = new Date().toISOString().slice(0, 10)

function git(args, options = {}) {
  return execFileSync('git', args, { cwd: root, stdio: 'inherit', ...options })
}

function gitOutput(args) {
  return execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
}

const dirty = gitOutput(['status', '--porcelain'])
if (dirty && !allowDirty && !dryRun) {
  console.error('The working tree has uncommitted changes:\n')
  console.error(dirty.split('\n').map((line) => `  ${line}`).join('\n'))
  console.error('\nCommit them first, or pass --allow-dirty if they belong in this release.')
  process.exit(1)
}

// ---------------------------------------------------------------- package files
const updatedPkg = { ...pkg, version: next }
const lock = readJson('package-lock.json')
const updatedLock = {
  ...lock,
  version: next,
  packages: {
    ...lock.packages,
    '': { ...(lock.packages?.[''] ?? {}), version: next },
  },
}

// ------------------------------------------------------------------- changelog
const changelog = read('CHANGELOG.md')
const unreleased = /## \[Unreleased\]\n\n([\s\S]*?)(?=\n## \[)/
const match = unreleased.exec(changelog)
if (!match) {
  console.error('CHANGELOG.md needs an “## [Unreleased]” section followed by another “## [” heading.')
  process.exit(1)
}
const pending = match[1].trim()
const notes = pending && pending.toLowerCase() !== 'nothing yet.' ? pending : '_No user-facing changes recorded._'
const updatedChangelog = changelog.replace(
  unreleased,
  `## [Unreleased]\n\nNothing yet.\n\n## [${next}] - ${today}\n\n${notes}\n`,
)

if (dryRun) {
  console.log(`Dry run: ${current} → ${next} (tag ${tag})`)
  console.log(`Would update: package.json, package-lock.json, VERSION, CHANGELOG.md`)
  console.log(`Would commit: chore(release): ${tag}${noTag ? ' (no tag)' : ` and tag ${tag}`}`)
  process.exit(0)
}

writeFileSync(file('package.json'), `${JSON.stringify(updatedPkg, null, 2)}\n`)
writeFileSync(file('package-lock.json'), `${JSON.stringify(updatedLock, null, 2)}\n`)
writeFileSync(file('VERSION'), `${next}\n`)
writeFileSync(file('CHANGELOG.md'), updatedChangelog)

// ------------------------------------------------------------------ commit + tag
const files = ['package.json', 'package-lock.json', 'VERSION', 'CHANGELOG.md']
git(['add', ...files])
git(['commit', '-m', `chore(release): ${tag}`])
if (!noTag) {
  git(['tag', '-a', tag, '-m', `Nexli ${next}`])
}

console.log(`\nReleased ${tag}.`)
console.log('Next:')
console.log(`  git push --follow-tags`)
console.log(`  # or, if the branch has no upstream: git push -u origin main --follow-tags`)
