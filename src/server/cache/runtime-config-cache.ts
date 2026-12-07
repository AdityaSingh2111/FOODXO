// src/server/cache/runtime-config-cache.ts
// Cookie-free public runtime_configs cache (revalidate = 300) with surgical admin invalidation.
import "server-only";

import { cache } from "react";

import { runCached, safeRevalidateTag } from "@/server/cache/cache-helpers";
import { getPublicRuntimeConfigs } from "@/server/data/repositories";
import { createPublicSupabaseClient } from "@/server/data/supabase/public";

import type { Tables } from "@/server/data/database.types";

export const RUNTIME_CONFIG_CACHE_TAG = "runtime-config";

/** Invalidates the cached public runtime configuration rows after an admin config update. */
export function revalidateRuntimeConfigCache(): void {
  safeRevalidateTag(RUNTIME_CONFIG_CACHE_TAG);
}

const loadCachedPublicRuntimeConfigRows = cache(
  (): Promise<readonly Tables<"runtime_configs">[] | null> =>
    runCached(
      async () => {
        const db = createPublicSupabaseClient();
        if (!db) return null;
        return getPublicRuntimeConfigs(db);
      },
      ["runtime-configs-public"],
      { revalidate: 300, tags: [RUNTIME_CONFIG_CACHE_TAG] }
    )
);

/**
 * Reads public `runtime_configs` rows via stateless anon RLS (`revalidate = 300`),
 * returning `null` when no public Supabase client is configured (test/local fallback),
 * deduplicated per React server request.
 */
export async function getCachedPublicRuntimeConfigRows(): Promise<
  readonly Tables<"runtime_configs">[] | null
> {
  return loadCachedPublicRuntimeConfigRows();
}
