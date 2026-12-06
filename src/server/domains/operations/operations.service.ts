// src/server/domains/operations/operations.service.ts
// Manages centralised runtime configuration resolution and aal2-authenticated admin updates.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { updateRuntimeConfigSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  getCachedPublicRuntimeConfigRows,
  revalidateRuntimeConfigCache,
} from "@/server/cache/runtime-config-cache";
import {
  getAllRuntimeConfigs,
  getPublicRuntimeConfigs,
  upsertRuntimeConfig,
} from "@/server/data/repositories";
import { createPublicSupabaseClient } from "@/server/data/supabase/public";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import {
  readPublicBooleanConfig,
  readPublicStringConfig,
  readRuntimeIntConfig,
  resolveEffectiveConfigFromRows,
  resolvePaymentFlagsFromRows,
} from "@/server/domains/operations/runtime-config-parsers";

import type { RuntimeFallbackDefaults } from "@/config/defaults";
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

async function loadPublicRuntimeConfigRows(
  client?: TypedSupabaseClient
): Promise<readonly Tables<"runtime_configs">[]> {
  if (!client) {
    const cached = await getCachedPublicRuntimeConfigRows();
    if (cached !== null) return cached;
  }
  const db = client ?? (await createServerSupabaseClient());
  return getPublicRuntimeConfigs(db);
}

/** Resolves effective runtime thresholds using cached public `runtime_configs` or a provided client. */
export async function getEffectiveRuntimeConfig(
  client?: TypedSupabaseClient
): Promise<RuntimeFallbackDefaults> {
  return resolveEffectiveConfigFromRows(await loadPublicRuntimeConfigRows(client));
}

/** Lists all centralised `runtime_configs` rows (restricted to `aal2`-verified admin). */
export async function getAdminRuntimeConfigs(
  client?: TypedSupabaseClient
): Promise<Tables<"runtime_configs">[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });
  return getAllRuntimeConfigs(db);
}

/** Validates and updates a centralised `runtime_configs` entry as an `aal2` admin. */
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

  const updated = await upsertRuntimeConfig(db, {
    key: parsed.key,
    value: safeJson.data,
    isPublic: PUBLIC_RUNTIME_KEYS.has(parsed.key),
    updatedBy: actor.userId,
    changeReason: parsed.changeReason,
  });
  revalidateRuntimeConfigCache();
  return updated;
}

export interface PublicManualUpiInstructions {
  readonly merchantVpa: string | null;
  readonly merchantPayeeName: string | null;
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

/** Reads centralised payment circuit-breaker booleans from public `runtime_configs`. */
export async function getPaymentRuntimeFlags(client?: TypedSupabaseClient): Promise<{
  readonly razorpayEnabled: boolean;
  readonly manualUpiFallbackEnabled: boolean;
}> {
  return resolvePaymentFlagsFromRows(await loadPublicRuntimeConfigRows(client));
}

/** Resolves effective thresholds and payment flags in one public `runtime_configs` read. */
export async function getCheckoutRuntimeSnapshot(client?: TypedSupabaseClient): Promise<{
  readonly effectiveConfig: RuntimeFallbackDefaults;
  readonly paymentFlags: {
    readonly razorpayEnabled: boolean;
    readonly manualUpiFallbackEnabled: boolean;
  };
}> {
  const rows = await loadPublicRuntimeConfigRows(client);
  return {
    effectiveConfig: resolveEffectiveConfigFromRows(rows),
    paymentFlags: resolvePaymentFlagsFromRows(rows),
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

/** Reads centralised ops alert thresholds and daily digest toggles from `runtime_configs`. */
export async function getOpsAlertRuntimeFlags(client?: TypedSupabaseClient): Promise<{
  readonly lowRatingAlertThreshold: number;
  readonly utrVerificationSlaMinutes: number;
  readonly demandMilestoneThreshold: number;
  readonly dailyDigestEnabled: boolean;
}> {
  const db = client ?? (await createServerSupabaseClient());
  const rows = await getAllRuntimeConfigs(db).catch(() => getPublicRuntimeConfigs(db));

  return {
    lowRatingAlertThreshold: Math.min(
      5,
      Math.max(0, readRuntimeIntConfig(rows, "ops.lowRatingAlertThreshold", 2))
    ),
    utrVerificationSlaMinutes: Math.max(
      1,
      readRuntimeIntConfig(rows, "ops.utrVerificationSlaMinutes", 10)
    ),
    demandMilestoneThreshold: Math.max(
      1,
      readRuntimeIntConfig(rows, "ops.demandMilestoneThreshold", 10)
    ),
    dailyDigestEnabled: readPublicBooleanConfig(rows, "ops.dailyDigestEnabled", true),
  };
}

/** Reads centralised growth promo, referral reward, and opt-in nudge defaults cleanly. */
export async function getGrowthRuntimeFlags(client?: TypedSupabaseClient): Promise<{
  readonly referralRewardPaise: number;
  readonly referralMinOrderPaise: number;
  readonly nudgesEnabled: boolean;
  readonly referralRewardToWallet: boolean;
  readonly walletPromoExpiryDays: number;
}> {
  const db = client ?? (await createServerSupabaseClient());
  const rows = await getAllRuntimeConfigs(db).catch(() => getPublicRuntimeConfigs(db));
  return {
    referralRewardPaise: readRuntimeIntConfig(rows, "growth.referralRewardPaise", 10_000),
    referralMinOrderPaise: readRuntimeIntConfig(rows, "growth.referralMinOrderPaise", 29_900),
    nudgesEnabled: readPublicBooleanConfig(rows, "growth.nudgesEnabled", true),
    referralRewardToWallet: readPublicBooleanConfig(rows, "wallet.referralRewardToWallet", true),
    walletPromoExpiryDays: readRuntimeIntConfig(rows, "wallet.promoExpiryDays", 180),
  };
}

/** Reads Platform Credits Wallet feature, promo expiry, and AAL2 goodwill caps cleanly. */
export async function getWalletRuntimeFlags(client?: TypedSupabaseClient): Promise<{
  readonly walletEnabled: boolean;
  readonly promoExpiryDays: number;
  readonly maxGoodwillCreditPaise: number;
  readonly referralRewardToWallet: boolean;
}> {
  const db = client ?? (await createServerSupabaseClient());
  const rows = await getAllRuntimeConfigs(db).catch(() => getPublicRuntimeConfigs(db));
  return {
    walletEnabled: readPublicBooleanConfig(rows, "wallet.enabled", true),
    promoExpiryDays: Math.max(1, readRuntimeIntConfig(rows, "wallet.promoExpiryDays", 180)),
    maxGoodwillCreditPaise: Math.max(
      1_000,
      readRuntimeIntConfig(rows, "wallet.maxGoodwillCreditPaise", 200_000)
    ),
    referralRewardToWallet: readPublicBooleanConfig(rows, "wallet.referralRewardToWallet", true),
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
