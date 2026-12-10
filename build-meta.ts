/**
 * Build metadata shared by `vite.config.ts` and `vitest.config.ts`.
 *
 * The version comes from package.json — the single source of truth — and the commit is
 * read from git (or from the CI environment when there is no checkout). See
 * docs/VERSIONING.md.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export interface ProjectMeta {
  name: string
  version: string
  commit: string
  builtAt: string
}

const root = path.dirname(fileURLToPath(import.meta.url))

function readCommit(): string {
  const fromEnvironment = process.env.APP_COMMIT ?? process.env.GITHUB_SHA ?? process.env.COMMIT_SHA
  if (fromEnvironment) return fromEnvironment.trim().slice(0, 7)
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim()
  } catch {
    return 'unknown'
  }
}

function readNameAndVersion(): { name: string; version: string } {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    name: string
    version: string
  }
  return { name: pkg.name, version: pkg.version }
}

/** Build metadata for the current run. Called once per config load. */
export function projectMeta(): ProjectMeta {
  const { name, version } = readNameAndVersion()
  return {
    name,
    version,
    commit: readCommit(),
    builtAt: new Date().toISOString(),
  }
}

/** The `define` values that make the version available to the app as constants. */
export function versionDefines(meta: ProjectMeta): Record<string, string> {
  return {
    __APP_VERSION__: JSON.stringify(meta.version),
    __BUILD_SHA__: JSON.stringify(meta.commit),
    __BUILD_TIME__: JSON.stringify(meta.builtAt),
  }
}
