/**
 * The running app's version, injected at build time from package.json.
 * Keep the version in package.json / VERSION / CHANGELOG in step — `npm run version:check`
 * enforces it and `npm run release` updates all three. See docs/VERSIONING.md.
 */
export const APP_VERSION = __APP_VERSION__
export const BUILD_SHA = __BUILD_SHA__
export const BUILD_TIME = __BUILD_TIME__

/** `1.0.0` → `v1.0.0`, for display. */
export const VERSION_LABEL = `v${APP_VERSION}`

/** `v1.0.0 · 22353f0` — short enough for a footer. */
export function buildLabel(): string {
  return BUILD_SHA && BUILD_SHA !== 'unknown' ? `${VERSION_LABEL} · ${BUILD_SHA}` : VERSION_LABEL
}

/** `v1.0.0 · 22353f0 · 10 Dec 2026` — what the profile dialog shows. */
export function fullBuildLabel(): string {
  const date = new Date(BUILD_TIME)
  if (Number.isNaN(date.getTime())) return buildLabel()
  const stamp = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
  return `${buildLabel()} · ${stamp}`
}
