// src/config/navigation.ts
// Centralized client-safe configuration and route-matching helpers for consumer navigation bars.
import { routes } from "@/config/routes";

export type MobileNavIconKey = "home" | "kitchens" | "tiffins" | "orders" | "wallet";

export interface MobileNavTab {
  /** Stable identifier for React keys and analytics/DOM attributes. */
  readonly id: string;
  /** Concise single-word label rendered below the icon (`<= 8` chars for 320px safety). */
  readonly label: string;
  /** Canonical destination path from `src/config/routes.ts`. */
  readonly href: string;
  /** Icon key mapped to Lucide icons inside `MobileBottomNav`. */
  readonly iconKey: MobileNavIconKey;
  /** Route prefixes highlighted as active (supports nested segments and sibling hubs). */
  readonly matchPrefixes: readonly string[];
}

export interface DesktopDiscoveryLink {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly matchPrefixes: readonly string[];
}

/**
 * Five-item primary mobile navigation destinations matching FOODXO's core consumer workflows.
 */
export const MOBILE_BOTTOM_NAV_ITEMS: readonly MobileNavTab[] = [
  {
    id: "home",
    label: "Home",
    href: routes.public.home,
    iconKey: "home",
    matchPrefixes: [routes.public.home],
  },
  {
    id: "kitchens",
    label: "Kitchens",
    href: routes.public.kitchens,
    iconKey: "kitchens",
    matchPrefixes: [routes.public.kitchens, "/localities"],
  },
  {
    id: "tiffins",
    label: "Tiffins",
    href: routes.customer.subscriptions,
    iconKey: "tiffins",
    matchPrefixes: [routes.customer.subscriptions, routes.public.tiffins],
  },
  {
    id: "orders",
    label: "Orders",
    href: routes.customer.orders,
    iconKey: "orders",
    matchPrefixes: [routes.customer.orders],
  },
  {
    id: "wallet",
    label: "Wallet",
    href: routes.customer.wallet,
    iconKey: "wallet",
    matchPrefixes: [routes.customer.wallet],
  },
] as const;

/**
 * Desktop (`>= lg`) single-row discovery links preserved separately from mobile 5-tab IA.
 */
export const DESKTOP_DISCOVERY_LINKS: readonly DesktopDiscoveryLink[] = [
  {
    id: "home",
    label: "Home",
    href: routes.public.home,
    matchPrefixes: [routes.public.home],
  },
  {
    id: "kitchens",
    label: "Kitchens",
    href: routes.public.kitchens,
    matchPrefixes: [routes.public.kitchens],
  },
  {
    id: "tiffins",
    label: "Tiffins",
    href: routes.public.tiffins,
    matchPrefixes: [routes.public.tiffins, routes.customer.subscriptions],
  },
  {
    id: "orders",
    label: "Orders",
    href: routes.customer.orders,
    matchPrefixes: [routes.customer.orders],
  },
] as const;

const TOP_LEVEL_MOBILE_NAV_ROUTES: ReadonlySet<string> = new Set(
  MOBILE_BOTTOM_NAV_ITEMS.map((item) => item.href)
);

/**
 * Strips trailing slashes (except root `/`) for consistent route comparisons.
 */
export function normalizeNavPath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

/**
 * Returns `true` exclusively on top-level consumer tab routes (`/`, `/kitchens`, `/subscriptions`,
 * `/orders`, `/wallet`) so deep transactional flows (`/kitchens/[slug]`, `/checkout`, `/orders/[id]`,
 * `/support`, legal) keep the bottom edge clear for sticky action bars.
 */
export function isTopLevelMobileNavRoute(pathname: string): boolean {
  return TOP_LEVEL_MOBILE_NAV_ROUTES.has(normalizeNavPath(pathname));
}

/**
 * Returns `true` strictly on food-discovery routes (`/` and `/kitchens`) where the floating
 * mobile cart dock is surfaced above `MobileBottomNav`.
 */
export function isDiscoveryCartRoute(pathname: string): boolean {
  const normalized = normalizeNavPath(pathname);
  return normalized === routes.public.home || normalized === routes.public.kitchens;
}

/**
 * Matches a route prefix cleanly across exact matches and nested child routes.
 */
export function isNavPrefixActive(pathname: string, matchPrefixes: readonly string[]): boolean {
  const normalized = normalizeNavPath(pathname);
  return matchPrefixes.some((prefix) => {
    if (prefix === routes.public.home) {
      return normalized === routes.public.home;
    }
    return normalized === prefix || normalized.startsWith(`${prefix}/`);
  });
}
