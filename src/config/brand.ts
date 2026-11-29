// src/config/brand.ts
// Centralized PWA & UI brand metadata derived solely from appConfig and semantic CSS tokens.
// Never hardcodes unapproved production brand names; colour values match src/styles/tokens.css.
import { appConfig } from "@/config/app";

const DEFAULT_SHORT_NAME = "Homemade";

/**
 * Authoritative brand display, manifest identity, and semantic theme colour constants.
 */
export const brandConfig = {
  name: appConfig.name,
  shortName: process.env.NEXT_PUBLIC_APP_SHORT_NAME?.trim() || DEFAULT_SHORT_NAME,
  description: appConfig.tagline,
  // Verified WCAG AA primary terracotta (--primitive-orange-600) and warm cream (--primitive-orange-50).
  themeColor: "#B8391E",
  backgroundColor: "#FDF3F1",
} as const;

export type BrandConfig = typeof brandConfig;
