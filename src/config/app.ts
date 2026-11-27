// src/config/app.ts
// Static application-wide identity defaults, localisation constants, and build-time feature flags.
// Uses a neutral internal identifier; production branding is driven by runtime_configs.

const DEFAULT_APP_NAME = "Homemade Food Marketplace";
const DEFAULT_APP_TAGLINE = "Fresh home-cooked meals from verified neighbourhood kitchens";

/**
 * Core application settings shared across server and client layers.
 */
export const appConfig = {
  name: process.env.NEXT_PUBLIC_APP_NAME?.trim() || DEFAULT_APP_NAME,
  tagline: process.env.NEXT_PUBLIC_APP_TAGLINE?.trim() || DEFAULT_APP_TAGLINE,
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
