// src/features/navigation/mobile-bottom-nav.tsx
// Route-aware glassmorphic mobile bottom tab bar rendered exclusively on top-level consumer routes.
"use client";

import { CalendarDays, Home, Receipt, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { LinkPendingPulse } from "@/components/ui/link-pending-indicator";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils/cn";

const TOP_LEVEL_MOBILE_NAV_ROUTES: ReadonlySet<string> = new Set([
  routes.public.home,
  routes.public.kitchens,
  routes.customer.orders,
  routes.customer.subscriptions,
]);

function normalizePath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

/**
 * Returns `true` exclusively on top-level consumer tab routes (`/`, `/kitchens`, `/subscriptions`,
 * `/orders`) so deep action flows (`/kitchens/[slug]`, `/checkout`, `/support`, legal) keep
 * the bottom edge clear for sticky action bars.
 */
export function isTopLevelMobileNavRoute(pathname: string): boolean {
  return TOP_LEVEL_MOBILE_NAV_ROUTES.has(normalizePath(pathname));
}

/**
 * Returns `true` strictly on food-discovery routes (`/` and `/kitchens`) where the floating
 * mobile cart dock is surfaced above `MobileBottomNav`.
 */
export function isDiscoveryCartRoute(pathname: string): boolean {
  const normalized = normalizePath(pathname);
  return normalized === routes.public.home || normalized === routes.public.kitchens;
}

const MOBILE_TABS = [
  { id: "home", label: "Home", href: routes.public.home, icon: Home },
  { id: "kitchens", label: "Kitchens", href: routes.public.kitchens, icon: UtensilsCrossed },
  {
    id: "subscriptions",
    label: "Tiffins",
    href: routes.customer.subscriptions,
    icon: CalendarDays,
  },
  { id: "orders", label: "Orders", href: routes.customer.orders, icon: Receipt },
] as const;

function isTabActive(pathname: string, href: string): boolean {
  if (href === routes.public.home) {
    return pathname === routes.public.home;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

const TAB_ITEM_CLASS =
  "focus-visible:outline-focus-ring relative flex min-h-[var(--control-hit-size)] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-md)] px-1 py-1 text-[11px] leading-tight font-medium transition-transform duration-100 active:scale-[0.95] motion-reduce:transform-none motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2";

function ActiveTabIndicator() {
  return (
    <span
      aria-hidden="true"
      className="bg-primary absolute top-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full"
    />
  );
}

export interface MobileBottomNavProps {
  /** Shell-level gate ensuring non-discovery/non-tab chrome modes suppress bottom tabs. */
  readonly enabled?: boolean | undefined;
}

/**
 * Route-aware 4-tab bottom navigation bar (`lg:hidden`) matching desktop IA (Home, Kitchens,
 * Tiffins, Orders) with pending feedback indicators and safe-area inset padding.
 */
export function MobileBottomNav({ enabled = true }: MobileBottomNavProps = {}) {
  const pathname = usePathname() ?? routes.public.home;

  if (!enabled || !isTopLevelMobileNavRoute(pathname)) {
    return null;
  }

  return (
    <div className="border-border-subtle bg-surface/92 fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden">
      <nav
        aria-label="Mobile navigation"
        className="mx-auto grid h-16 max-w-lg grid-cols-4 items-center gap-1 px-2"
      >
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = isTabActive(pathname, tab.href);
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                TAB_ITEM_CLASS,
                active
                  ? "text-primary font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              )}
            >
              {active ? <ActiveTabIndicator /> : null}
              <LinkPendingPulse />
              <Icon aria-hidden="true" className="size-4" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
