import { defineConfig } from 'vitest/config'
import { projectMeta, versionDefines } from './build-meta.ts'

const meta = projectMeta()

/**
 * Unit tests run in plain Node — the modules under test are pure, and the few that touch
 * `localStorage` install a small stub. Component tests opt into jsdom with a
 * `// @vitest-environment jsdom` comment and share the Testing Library setup below.
 * Build-time constants are provided here exactly as Vite provides them in the app.
 */
export default defineConfig({
  define: versionDefines(meta),
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    restoreMocks: true,
    reporters: ['default'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/vite-env.d.ts', 'src/lib/types.ts'],
      // Baseline just under today's numbers so the gate blocks regressions;
      // raise these as pages and the cloud backend gain tests.
      thresholds: {
        lines: 32,
        functions: 28,
        branches: 28,
        statements: 30,
      },
    },
  },
})
