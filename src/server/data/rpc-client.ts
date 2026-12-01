// src/server/data/rpc-client.ts
// Shared server-only helper for invoking migration-added Postgres RPCs before generated types regenerate.
import "server-only";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

interface RpcCallable {
  rpc(
    fn: string,
    params?: Record<string, unknown>
  ): PromiseLike<{ readonly data: unknown; readonly error: unknown }>;
}

/**
 * Invokes a PostgreSQL RPC on a `TypedSupabaseClient` with explicit parameters,
 * keeping generated `database.types.ts` untouched while preserving strict TypeScript checks.
 */
export async function invokePostgresRpc(
  client: TypedSupabaseClient,
  fn: string,
  params: Record<string, unknown>
): Promise<{ readonly data: unknown; readonly error: unknown }> {
  // TypedSupabaseClient implements `.rpc(fn, params)` at runtime; narrowed here solely for 00013 RPC signatures.
  const callable = client as unknown as RpcCallable;
  return callable.rpc(fn, params);
}
