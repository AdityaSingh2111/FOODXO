// src/server/data/supabase/service.ts
// Dedicated server-only Supabase client authenticating with SUPABASE_SERVICE_ROLE_KEY.
// Strictly for system jobs, cron workers, and internal bootstrap; NEVER replace RLS user clients on user requests.
import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getClientEnv } from "@/config/env.client";
import { requireServerSecret } from "@/config/env.server";
import { AppError } from "@/lib/errors/app-error";

import type { Database } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Creates a stateless privileged service-role Supabase client that bypasses RLS.
 * MUST ONLY be used for internal system tasks and background jobs — never on user-scoped requests.
 */
export function createServiceRoleClient(): TypedSupabaseClient {
  const { NEXT_PUBLIC_SUPABASE_URL } = getClientEnv();
  if (!NEXT_PUBLIC_SUPABASE_URL) {
    throw new AppError("INTERNAL_ERROR", "NEXT_PUBLIC_SUPABASE_URL is not configured.");
  }

  const serviceRoleKey = requireServerSecret("SUPABASE_SERVICE_ROLE_KEY");

  return createClient<Database>(NEXT_PUBLIC_SUPABASE_URL, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
