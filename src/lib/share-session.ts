/**
 * A one-time share link is swapped for a session key the first time it is
 * opened. That key is kept here, so reloading the page (or returning in another
 * tab) still works — while the link itself stays spent.
 */
const PREFIX = 'tally.share.'

export function getShareSession(token: string): string | null {
  try {
    return localStorage.getItem(PREFIX + token)
  } catch {
    return null
  }
}

export function setShareSession(token: string, session: string) {
  try {
    localStorage.setItem(PREFIX + token, session)
  } catch {
    /* storage can be unavailable */
  }
}

export function clearShareSession(token: string) {
  try {
    localStorage.removeItem(PREFIX + token)
  } catch {
    /* ignore */
  }
}
