// src/config/app.ts
// Static application-wide localisation constants and feature flags; identity delegates to brandConfig.
import { brandConfig } from "@/config/brand";

export { brandConfig };
export type { BrandConfig } from "@/config/brand";

/**
 * Core application settings shared across server and client layers.
 */
export const appConfig = {
  name: brandConfig.name,
  shortName: brandConfig.shortName,
  tagline: brandConfig.tagline,
  description: brandConfig.description,
  currency: "INR",
  locale: "en-IN",
  timezone: "Asia/Kolkata",
  defaultPageSize: 20,
  flags: {
    enableSubscriptions: false,
    enableDeliveryRole: false,
    enableDarkModeToggle: false,
    enableAutomatedGateway: false,
  },
} as const;

export type AppConfig = typeof appConfig;
