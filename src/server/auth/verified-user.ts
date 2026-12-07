// src/server/auth/verified-user.ts
// Request-scoped React.cache() deduplication for live Supabase auth.getUser() verification.
import "server-only";

import { cache } from "react";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";
import type { User } from "@supabase/supabase-js";

export interface VerifiedAuthUserResult {
  readonly user: User | null;
  readonly failed: boolean;
}

const loadVerifiedAuthUserCached = cache(
  async (client: TypedSupabaseClient): Promise<VerifiedAuthUserResult> => {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) {
      return { user: null, failed: true };
    }
    return { user: data.user, failed: false };
  }
);

/**
 * Verifies the active Supabase user via live `auth.getUser()`, memoized per React server request
 * by Supabase client instance so `session.ts`, `authorize()`, and domain services never trigger
 * redundant Auth server round-trips within a single render pass.
 */
export async function getRequestVerifiedAuthUser(
  client: TypedSupabaseClient,
  options?: { readonly bypassCache?: boolean | undefined }
): Promise<VerifiedAuthUserResult> {
  if (options?.bypassCache) {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) {
      return { user: null, failed: true };
    }
    return { user: data.user, failed: false };
  }
  return loadVerifiedAuthUserCached(client);
}
