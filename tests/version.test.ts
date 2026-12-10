import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_VERSION, BUILD_SHA, VERSION_LABEL, buildLabel, fullBuildLabel } from '../src/lib/version'
import { describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
const pkg = JSON.parse(read('package.json')) as { name: string; version: string; license: string }

describe('project version', () => {
  it('is a valid semantic version', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/)
    expect(pkg.version).toBe('1.0.0')
  })

  it('matches VERSION, package-lock and the changelog', () => {
    expect(read('VERSION').trim()).toBe(pkg.version)

    const lock = JSON.parse(read('package-lock.json')) as {
      version: string
      packages: Record<string, { version?: string }>
    }
    expect(lock.version).toBe(pkg.version)
    expect(lock.packages['']?.version).toBe(pkg.version)
    expect(read('CHANGELOG.md')).toContain(`## [${pkg.version}]`)
  })

  it('is injected into the app build', () => {
    expect(APP_VERSION).toBe(pkg.version)
    expect(VERSION_LABEL).toBe(`v${pkg.version}`)
    expect(buildLabel()).toContain(`v${pkg.version}`)
    expect(fullBuildLabel()).toContain(`v${pkg.version}`)
    expect(BUILD_SHA.length).toBeGreaterThan(0)
  })

  it('ships under the MIT license', () => {
    expect(pkg.license).toBe('MIT')
    expect(read('LICENSE')).toContain('MIT License')
  })
})
