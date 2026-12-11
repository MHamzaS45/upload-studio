import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const isSupabaseConfigured = Boolean(url && publishableKey)

// The placeholder keeps module initialization safe; every network path is gated by isSupabaseConfigured.
export const supabase = createClient(url || 'https://placeholder.invalid', publishableKey || 'unconfigured')

export async function ensureAnonymousUser() {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured: VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are missing.')
  }

  const { data: sessionData } = await supabase.auth.getSession()
  if (sessionData.session?.user) return sessionData.session.user

  const { data, error } = await supabase.auth.signInAnonymously()
  if (error) throw error
  if (!data.user) throw new Error('Anonymous sign-in did not return a user.')
  return data.user
}
