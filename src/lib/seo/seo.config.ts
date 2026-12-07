// src/lib/seo/seo.config.ts
// Single source of truth for SEO character budgets, indexing thresholds, and entity schema defaults.
import { brandConfig } from "@/config/brand";

/**
 * Authoritative technical SEO limits and indexing guardrails across all routes.
 */
export const SEO_LIMITS = {
  /** Target SERP title ceiling including brand suffix. */
  maxTitleChars: 60,
  /** Target meta description ceiling for SERP snippet display. */
  maxDescriptionChars: 155,
  /** Minimum approved kitchens required before a locality hub is indexed. */
  minLocalityHubKitchens: 1,
  /** Minimum active tiffin kitchens required before a tiffin hub is indexed. */
  minTiffinHubKitchens: 1,
  /** Minimum items required before emitting Schema.org ItemList markup. */
  minItemListItems: 2,
} as const;

/**
 * Query parameter keys on `/kitchens` that alter filtering, search, coordinates, or pagination
 * and must trigger `noindex` metadata pointing canonical back to `/kitchens`.
 */
export const DIRECTORY_NOFOLLOW_QUERY_KEYS = ["q", "lat", "lng", "saved"] as const;

/**
 * Query parameter keys on `/kitchens` that preserve `follow` while blocking duplicate indexation.
 */
export const DIRECTORY_FOLLOW_QUERY_KEYS = [
  "locality",
  "accepting",
  "verified",
  "veg",
  "diet",
  "slot",
  "tiffin",
  "sort",
  "show",
  "browse",
  "tab",
] as const;

/**
 * Resolves the raster 512x512 PNG brand logo path required for Google Organization rich results.
 */
export function getOrganizationRasterLogoPath(): string {
  return brandConfig.identity.icons.pwa512;
}

/**
 * Returns normalized non-empty social profile URLs for `Organization.sameAs`.
 */
export function getConfiguredBrandSameAs(): readonly string[] {
  return Object.values(brandConfig.urls.socials).filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0
  );
}
