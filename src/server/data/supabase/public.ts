// src/server/data/supabase/public.ts
// Stateless anonymous RLS-enforced Supabase client safe for cookie-free public build queries (e.g., sitemap).
import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getClientEnv } from "@/config/env.client";

import type { Database } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Returns a cookie-free anonymous Supabase client enforcing public RLS policies,
 * or `null` when public Supabase env vars are not configured.
 */
export function createPublicSupabaseClient(): TypedSupabaseClient | null {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = getClientEnv();
  if (!NEXT_PUBLIC_SUPABASE_URL || !NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }

  return createClient<Database>(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
