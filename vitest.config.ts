import { defineConfig } from 'vitest/config'
import { projectMeta, versionDefines } from './build-meta.ts'

const meta = projectMeta()

/**
 * Unit tests run in plain Node — the modules under test are pure, and the few that touch
 * `localStorage` install a small stub. Build-time constants are provided here exactly as
 * Vite provides them in the app.
 */
export default defineConfig({
  define: versionDefines(meta),
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    restoreMocks: true,
    reporters: ['default'],
  },
})
