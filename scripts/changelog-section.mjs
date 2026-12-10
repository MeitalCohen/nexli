/**
 * Prints the CHANGELOG section for one version, for the GitHub release body.
 *   node scripts/changelog-section.mjs v1.0.0
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tag = process.argv[2]

if (!tag) {
  console.error('Usage: node scripts/changelog-section.mjs vX.Y.Z')
  process.exit(1)
}

const version = tag.replace(/^v/, '')
const changelog = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')
const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Match the heading (and its " - YYYY-MM-DD" suffix) separately from the body.
const section = new RegExp(`## \\[${escaped}\\]([^\\n]*)\\n([\\s\\S]*?)(?=\\n## \\[|$)`).exec(changelog)

if (!section) {
  console.error(`CHANGELOG.md has no section for ${version}`)
  process.exit(1)
}

const released = section[1].trim().replace(/^-\s*/, '')
const body = section[2].trim()
console.log(`# Nexli v${version}`)
if (released) console.log(`\n_Released ${released}_`)
console.log(`\n${body}`)
