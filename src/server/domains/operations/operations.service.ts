// src/server/domains/operations/operations.service.ts
// Manages centralised runtime configuration resolution and aal2-authenticated admin updates.
import "server-only";

import { z } from "zod";

import { runtimeFallbackDefaults } from "@/config/defaults";
import { AppError } from "@/lib/errors/app-error";
import { runtimeConfigValueSchemas, updateRuntimeConfigSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  getAllRuntimeConfigs,
  getPublicRuntimeConfigs,
  upsertRuntimeConfig,
} from "@/server/data/repositories";
import { createPublicSupabaseClient } from "@/server/data/supabase/public";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import type { RuntimeFallbackDefaults } from "@/config/defaults";
import type { RuntimeConfigKey } from "@/lib/validation";
import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const nonNullJsonSchema: z.ZodType<NonNullable<Json>> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.union([nonNullJsonSchema, z.null()])),
    z.record(z.string(), z.union([nonNullJsonSchema, z.null()])),
  ])
);

const PUBLIC_RUNTIME_KEYS = new Set<string>([
  "minOrderPaise",
  "deliveryFeePaise",
  "freeDeliveryThresholdPaise",
  "enabledMealCategories",
]);

function applyConfigOverride(
  target: Record<RuntimeConfigKey, unknown>,
  key: string,
  rawValue: Json
): void {
  if (!(key in runtimeConfigValueSchemas)) {
    return;
  }

  const typedKey = key as RuntimeConfigKey; // Safe: runtime check confirms key is in runtimeConfigValueSchemas.
  const schema = runtimeConfigValueSchemas[typedKey];
  const parsed = schema.safeParse(rawValue);
  if (parsed.success) {
    target[typedKey] = parsed.data;
  }
}

/**
 * Resolves effective runtime thresholds by merging `is_public = true` DB overrides
 * on top of compile-time safe defaults from `src/config/defaults.ts`.
 */
export async function getEffectiveRuntimeConfig(
  client?: TypedSupabaseClient
): Promise<RuntimeFallbackDefaults> {
  const db = client ?? (await createServerSupabaseClient());
  const rows = await getPublicRuntimeConfigs(db);

  const merged: Record<RuntimeConfigKey, unknown> = { ...runtimeFallbackDefaults };
  for (const row of rows) {
    applyConfigOverride(merged, row.key, row.value);
  }

  // Safe: every key in `merged` started from `runtimeFallbackDefaults` and was validated against `runtimeConfigValueSchemas`.
  return merged as RuntimeFallbackDefaults;
}

/**
 * Lists all centralised `runtime_configs` rows (restricted to `aal2`-verified admin).
 */
export async function getAdminRuntimeConfigs(
  client?: TypedSupabaseClient
): Promise<Tables<"runtime_configs">[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });
  return getAllRuntimeConfigs(db);
}

/**
 * Validates and updates a centralised `runtime_configs` entry as an `aal2` admin.
 */
export async function updateRuntimeConfig(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<Tables<"runtime_configs">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", client: db });

  const parsed = updateRuntimeConfigSchema.parse(input);
  const safeJson = nonNullJsonSchema.safeParse(parsed.value);
  if (!safeJson.success) {
    throw new AppError("VALIDATION_ERROR", "Configuration value must be non-null valid JSON.");
  }

  return upsertRuntimeConfig(db, {
    key: parsed.key,
    value: safeJson.data,
    isPublic: PUBLIC_RUNTIME_KEYS.has(parsed.key),
    updatedBy: actor.userId,
    changeReason: parsed.changeReason,
  });
}

export interface PublicManualUpiInstructions {
  readonly merchantVpa: string | null;
  readonly merchantPayeeName: string | null;
}

function readPublicStringConfig(
  rows: readonly Tables<"runtime_configs">[],
  keys: readonly string[]
): string | null {
  for (const key of keys) {
    const match = rows.find((row) => row.key === key);
    if (match && typeof match.value === "string" && match.value.trim().length > 0) {
      return match.value.trim();
    }
  }
  return null;
}

/**
 * Reads optional public manual UPI merchant VPA and payee display name from `runtime_configs`
 * without inventing or hardcoding fallback merchant credentials.
 */
export async function getPublicManualUpiInstructions(
  client?: TypedSupabaseClient
): Promise<PublicManualUpiInstructions> {
  const db = client ?? (await createServerSupabaseClient());
  const rows = await getPublicRuntimeConfigs(db);

  return {
    merchantVpa: readPublicStringConfig(rows, ["upi.merchantVpa", "merchantUpiVpa"]),
    merchantPayeeName: readPublicStringConfig(rows, [
      "upi.payeeName",
      "merchantUpiPayeeName",
      "app.name",
    ]),
  };
}

function readPublicBooleanConfig(
  rows: readonly Tables<"runtime_configs">[],
  key: string,
  fallback: boolean
): boolean {
  const match = rows.find((row) => row.key === key);
  return typeof match?.value === "boolean" ? match.value : fallback;
}

/**
 * Reads centralised payment circuit-breaker booleans (`payments.razorpayEnabled`,
 * `payments.manualUpiFallbackEnabled`) from public `runtime_configs`.
 */
export async function getPaymentRuntimeFlags(client?: TypedSupabaseClient): Promise<{
  readonly razorpayEnabled: boolean;
  readonly manualUpiFallbackEnabled: boolean;
}> {
  const db = client ?? (await createServerSupabaseClient());
  const rows = await getPublicRuntimeConfigs(db);

  return {
    razorpayEnabled: readPublicBooleanConfig(rows, "payments.razorpayEnabled", true),
    manualUpiFallbackEnabled: readPublicBooleanConfig(
      rows,
      "payments.manualUpiFallbackEnabled",
      true
    ),
  };
}

/**
 * Reads centralised operational toggles (`ops.autoCancelOnChefTimeout`, `ops.deliveryPinEnabled`).
 * Accepts an authenticated/admin/service client; falls back cleanly to public configs or defaults.
 */
export async function getOpsRuntimeFlags(client?: TypedSupabaseClient): Promise<{
  readonly autoCancelOnChefTimeout: boolean;
  readonly deliveryPinEnabled: boolean;
}> {
  const db = client ?? (await createServerSupabaseClient());
  const rows = await getAllRuntimeConfigs(db).catch(() => getPublicRuntimeConfigs(db));

  return {
    autoCancelOnChefTimeout: readPublicBooleanConfig(rows, "ops.autoCancelOnChefTimeout", true),
    deliveryPinEnabled: readPublicBooleanConfig(rows, "ops.deliveryPinEnabled", true),
  };
}

function readRuntimeIntConfig(
  rows: readonly Tables<"runtime_configs">[],
  key: string,
  fallback: number
): number {
  const match = rows.find((row) => row.key === key);
  return typeof match?.value === "number" && Number.isFinite(match.value) && match.value >= 0
    ? Math.trunc(match.value)
    : fallback;
}

/** Reads centralised growth promo, referral reward, and opt-in nudge defaults cleanly. */
export async function getGrowthRuntimeFlags(client?: TypedSupabaseClient): Promise<{
  readonly referralRewardPaise: number;
  readonly referralMinOrderPaise: number;
  readonly nudgesEnabled: boolean;
}> {
  const db = client ?? (await createServerSupabaseClient());
  const rows = await getAllRuntimeConfigs(db).catch(() => getPublicRuntimeConfigs(db));
  return {
    referralRewardPaise: readRuntimeIntConfig(rows, "growth.referralRewardPaise", 10_000),
    referralMinOrderPaise: readRuntimeIntConfig(rows, "growth.referralMinOrderPaise", 29_900),
    nudgesEnabled: readPublicBooleanConfig(rows, "growth.nudgesEnabled", true),
  };
}

/** Bounded 3s Postgres connectivity probe for `/api/health`; swallows errors safely. */
export async function probePostgresHealth(timeoutMs = 3_000): Promise<boolean> {
  let client: TypedSupabaseClient | null = null;
  try {
    client = createServiceRoleClient();
  } catch {
    client = createPublicSupabaseClient();
  }
  if (!client) return false;

  const queryPromise = Promise.resolve(client.from("runtime_configs").select("key").limit(1))
    .then(({ error }) => !error)
    .catch(() => false);
  const timeoutPromise = new Promise<boolean>((resolve) => {
    setTimeout(() => resolve(false), timeoutMs);
  });
  return Promise.race([queryPromise, timeoutPromise]);
}
