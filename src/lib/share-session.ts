/**
 * A one-time share link is swapped for a session key the first time it is
 * opened. That key is kept here, so reloading the page (or returning in another
 * tab) still works — while the link itself stays spent.
 */
const PREFIX = 'nexli.share.'
/** Sessions redeemed under the app's previous name still work for this browser. */
const LEGACY_PREFIXES = ['tally.share.']

function readSession(token: string): string | null {
  const current = localStorage.getItem(PREFIX + token)
  if (current) return current
  for (const legacyPrefix of LEGACY_PREFIXES) {
    const legacy = localStorage.getItem(legacyPrefix + token)
    if (!legacy) continue
    localStorage.setItem(PREFIX + token, legacy)
    localStorage.removeItem(legacyPrefix + token)
    return legacy
  }
  return null
}

export function getShareSession(token: string): string | null {
  try {
    return readSession(token)
  } catch {
    return null
  }
}

export function setShareSession(token: string, session: string) {
  try {
    localStorage.setItem(PREFIX + token, session)
    for (const legacyPrefix of LEGACY_PREFIXES) localStorage.removeItem(legacyPrefix + token)
  } catch {
    /* storage can be unavailable */
  }
}

export function clearShareSession(token: string) {
  try {
    localStorage.removeItem(PREFIX + token)
    for (const legacyPrefix of LEGACY_PREFIXES) localStorage.removeItem(legacyPrefix + token)
  } catch {
    /* ignore */
  }
}
