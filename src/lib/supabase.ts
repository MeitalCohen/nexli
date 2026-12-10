import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()

/**
 * With both values present the app runs in "cloud" mode: accounts, sharing and
 * sync. Without them it runs fully offline in "local" mode so you can try it
 * immediately — no sign-up, everything in this browser.
 */
export const cloudEnabled = Boolean(url && anonKey)

export const supabase: SupabaseClient | null = cloudEnabled
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null

export interface ProviderAvailability {
  google: boolean
  facebook: boolean
}

/**
 * Supabase exposes which external providers are enabled at /auth/v1/settings.
 * If the check fails we assume they are available and let the click explain.
 */
export async function getProviderAvailability(): Promise<ProviderAvailability> {
  const fallback = { google: true, facebook: true }
  if (!url || !anonKey) return fallback
  try {
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } })
    if (!response.ok) return fallback
    const data = (await response.json()) as { external?: Record<string, boolean> }
    return {
      google: Boolean(data.external?.google),
      facebook: Boolean(data.external?.facebook),
    }
  } catch {
    return fallback
  }
}
