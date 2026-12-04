// src/server/domains/operations/runtime-config-parsers.ts
// Pure parsing helpers mapping runtime_configs JSON rows into validated domain threshold and flag objects.
import "server-only";

import { runtimeFallbackDefaults } from "@/config/defaults";
import { runtimeConfigValueSchemas } from "@/lib/validation";

import type { RuntimeFallbackDefaults } from "@/config/defaults";
import type { RuntimeConfigKey } from "@/lib/validation";
import type { Json, Tables } from "@/server/data/database.types";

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

/** Merges DB overrides onto `runtimeFallbackDefaults`. */
export function resolveEffectiveConfigFromRows(
  rows: readonly Tables<"runtime_configs">[]
): RuntimeFallbackDefaults {
  const merged: Record<RuntimeConfigKey, unknown> = { ...runtimeFallbackDefaults };
  for (const row of rows) applyConfigOverride(merged, row.key, row.value);
  // Safe: every key started from `runtimeFallbackDefaults` and was schema-validated.
  return merged as RuntimeFallbackDefaults;
}

/** Reads the first non-empty string value for the given ordered keys. */
export function readPublicStringConfig(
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

/** Reads a boolean value from `runtime_configs` rows with fallback. */
export function readPublicBooleanConfig(
  rows: readonly Tables<"runtime_configs">[],
  key: string,
  fallback: boolean
): boolean {
  const match = rows.find((row) => row.key === key);
  return typeof match?.value === "boolean" ? match.value : fallback;
}

/** Reads a non-negative integer value from `runtime_configs` rows with fallback. */
export function readRuntimeIntConfig(
  rows: readonly Tables<"runtime_configs">[],
  key: string,
  fallback: number
): number {
  const match = rows.find((row) => row.key === key);
  return typeof match?.value === "number" && Number.isFinite(match.value) && match.value >= 0
    ? Math.trunc(match.value)
    : fallback;
}

/** Extracts centralized Stage-2 payment gateway circuit-breaker booleans. */
export function resolvePaymentFlagsFromRows(rows: readonly Tables<"runtime_configs">[]): {
  readonly razorpayEnabled: boolean;
  readonly manualUpiFallbackEnabled: boolean;
} {
  return {
    razorpayEnabled: readPublicBooleanConfig(rows, "payments.razorpayEnabled", true),
    manualUpiFallbackEnabled: readPublicBooleanConfig(
      rows,
      "payments.manualUpiFallbackEnabled",
      true
    ),
  };
}
