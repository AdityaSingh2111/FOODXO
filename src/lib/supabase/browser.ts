// src/lib/supabase/browser.ts
// Client-safe singleton Supabase browser client backed by @supabase/ssr and public env vars.
// Never imports database.types.ts or any server-only module.
"use client";

import { createBrowserClient } from "@supabase/ssr";

import { getClientEnv } from "@/config/env.client";
import { AppError } from "@/lib/errors/app-error";

import type { SupabaseClient } from "@supabase/supabase-js";

interface EmptyPublicSchema {
  Tables: Record<string, never>;
  Views: Record<string, never>;
  Functions: Record<string, never>;
  Enums: Record<string, never>;
  CompositeTypes: Record<string, never>;
}

export interface BrowserSupabaseDatabase {
  public: EmptyPublicSchema;
}

export type BrowserSupabaseClient = SupabaseClient<BrowserSupabaseDatabase>;

let browserClient: BrowserSupabaseClient | null = null;

/**
 * Returns a singleton Supabase browser client configured via `getClientEnv()`.
 * Throws `CONFIG_ERROR` if public Supabase credentials are missing.
 */
export function createBrowserSupabaseClient(): BrowserSupabaseClient {
  if (browserClient) {
    return browserClient;
  }

  const env = getClientEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Supabase browser client requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }

  browserClient = createBrowserClient<BrowserSupabaseDatabase>(url, anonKey);
  return browserClient;
}
