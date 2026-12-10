import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { projectMeta, versionDefines } from './build-meta.ts'

const meta = projectMeta()

/**
 * Stamps the build with its version and commit:
 * - `<meta name="nexli-version">` and `<meta name="nexli-build">` in index.html
 * - `/version.json` in dist, so a deployment can be checked with one request
 */
function buildStamp(): Plugin {
  return {
    name: 'nexli-build-stamp',
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          { tag: 'meta', attrs: { name: 'nexli-version', content: meta.version }, injectTo: 'head' },
          { tag: 'meta', attrs: { name: 'nexli-build', content: meta.commit }, injectTo: 'head' },
        ],
      }
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify(meta, null, 2)}\n`,
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), buildStamp()],
  define: versionDefines(meta),
  server: {
    port: 5180,
    watch: { ignored: ['**/.shots/**', '**/.chrome-profile*/**', '**/.npm-cache/**'] },
  },
  preview: { port: 4173 },
})
