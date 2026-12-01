// src/server/data/repositories/idempotency.repo.ts
// Transactional server-side idempotency guard backed by public.idempotency_records PostgreSQL RPCs.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { idempotencyKeySchema, uuidSchema } from "@/lib/validation";
import { mapPostgresError } from "@/server/data/pg-error";
import { invokePostgresRpc } from "@/server/data/rpc-client";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const claimIdempotencySchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("claimed") }),
  z.object({ state: z.literal("in_progress") }),
  z.object({ state: z.literal("completed"), response_payload: z.unknown() }),
]);

export type ClaimIdempotencyResult = z.infer<typeof claimIdempotencySchema>;

export interface WithServerIdempotencyOptions<T> {
  /** Optional scoped Supabase client (defaults to SSR request client). */
  readonly client?: TypedSupabaseClient | undefined;
  /** Logical operation identifier preventing cross-endpoint key reuse. */
  readonly operation?: string | undefined;
  /** Optional Zod schema validating replayed JSONB payloads. */
  readonly schema?: z.ZodType<T> | undefined;
}

/**
 * Atomically claims or reads an idempotency record via `claim_idempotency_key` RPC.
 */
export async function claimIdempotencyKeyRpc(
  client: TypedSupabaseClient,
  params: { readonly key: string; readonly userId: string; readonly operation: string }
): Promise<ClaimIdempotencyResult> {
  const { data, error } = await invokePostgresRpc(client, "claim_idempotency_key", {
    p_key: params.key,
    p_operation: params.operation,
    p_user_id: params.userId,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to verify request idempotency.");
  }

  return claimIdempotencySchema.parse(data);
}

/**
 * Persists a successful mutation payload in `idempotency_records` via `complete_idempotency_key` RPC.
 */
export async function completeIdempotencyKeyRpc(
  client: TypedSupabaseClient,
  params: { readonly key: string; readonly userId: string; readonly responsePayload: unknown }
): Promise<void> {
  const { error } = await invokePostgresRpc(client, "complete_idempotency_key", {
    p_key: params.key,
    p_response_payload: params.responsePayload ?? null,
    p_user_id: params.userId,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to record idempotency completion.");
  }
}

/**
 * Releases an `in_progress` idempotency claim on failure so the user can retry cleanly.
 */
export async function releaseIdempotencyKeyRpc(
  client: TypedSupabaseClient,
  params: { readonly key: string; readonly userId: string }
): Promise<void> {
  const { error } = await invokePostgresRpc(client, "release_idempotency_key", {
    p_key: params.key,
    p_user_id: params.userId,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to release idempotency lock.");
  }
}

/**
 * Executes `action()` at most once per `(userId, key)` pair:
 * - Returns the cached response immediately when `key` was already completed by `userId`.
 * - Rejects simultaneous in-flight duplicates with `CONFLICT`.
 * - Releases the claim if `action()` fails so transient errors can be retried safely.
 */
export async function withServerIdempotency<T>(
  key: string,
  userId: string,
  action: () => Promise<T>,
  options?: WithServerIdempotencyOptions<T>
): Promise<T> {
  const validKey = idempotencyKeySchema.parse(key);
  const validUserId = uuidSchema.parse(userId);
  const operation = options?.operation ?? "server_action";
  const db = options?.client ?? (await createServerSupabaseClient());

  const claim = await claimIdempotencyKeyRpc(db, {
    key: validKey,
    userId: validUserId,
    operation,
  });

  if (claim.state === "completed") {
    if (options?.schema) {
      return options.schema.parse(claim.response_payload);
    }
    // Cached response payload was previously persisted by this exact operation and userId.
    return claim.response_payload as T;
  }

  if (claim.state === "in_progress") {
    throw new AppError("CONFLICT", "This request is already being processed. Please wait.");
  }

  let result: T;
  try {
    result = await action();
  } catch (error: unknown) {
    try {
      await releaseIdempotencyKeyRpc(db, { key: validKey, userId: validUserId });
    } catch {
      // Never mask the original domain error if releasing the lock fails.
    }
    throw error;
  }

  await completeIdempotencyKeyRpc(db, {
    key: validKey,
    userId: validUserId,
    responsePayload: result,
  });

  return result;
}
