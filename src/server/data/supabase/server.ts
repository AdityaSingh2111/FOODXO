// src/server/data/supabase/server.ts
// Next.js 16 SSR Supabase client backed by async request cookies (RLS-enforced user context).
import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getClientEnv } from "@/config/env.client";
import { AppError } from "@/lib/errors/app-error";

import type { Database } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Creates a request-scoped, cookie-backed Supabase client enforcing Row Level Security.
 * Safe in Server Components, Server Actions, and Route Handlers.
 */
export async function createServerSupabaseClient(): Promise<TypedSupabaseClient> {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = getClientEnv();
  if (!NEXT_PUBLIC_SUPABASE_URL || !NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Supabase public client environment variables are not configured."
    );
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Component cookie stores are read-only; middleware persists refreshed session cookies.
        }
      },
    },
  });
}
