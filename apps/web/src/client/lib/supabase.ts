import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const adapter = import.meta.env.VITE_PM_ADAPTER as string | undefined;

export const isSupabaseConfigured =
  adapter === 'supabase' && Boolean(url) && Boolean(anonKey);

export const supabaseClient: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!)
  : null;
