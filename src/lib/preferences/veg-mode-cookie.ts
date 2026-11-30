// src/lib/preferences/veg-mode-cookie.ts
// SSR-safe Pure Veg preference cookie constants, parsers, and serializers.
import { brandConfig } from "@/config/brand";

const BRAND_SLUG = brandConfig.shortName
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "_")
  .replace(/^_+|_+$/g, "");

/** Persistent cookie and localStorage key synced between Client Components and SSR discovery pages. */
export const VEG_MODE_COOKIE_NAME = `${BRAND_SLUG || "app"}_veg_mode`;

/** Parses a raw Pure Veg Mode cookie or storage value (`"1"` / `"true"`) into a strict boolean. */
export function parseVegModeCookie(rawValue: string | null | undefined): boolean {
  if (!rawValue) return false;
  let trimmed = rawValue.trim();
  try {
    trimmed = decodeURIComponent(trimmed).trim();
  } catch {
    return false;
  }
  return trimmed === "1" || trimmed.toLowerCase() === "true";
}

/** Serializes a Pure Veg Mode boolean into the canonical compact `"1"` / `"0"` cookie string. */
export function serializeVegModeCookie(enabled: boolean): "1" | "0" {
  return enabled ? "1" : "0";
}
