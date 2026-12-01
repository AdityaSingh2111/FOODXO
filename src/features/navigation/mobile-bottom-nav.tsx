// src/features/navigation/mobile-bottom-nav.tsx
// Route-aware glassmorphic mobile bottom tab bar rendered exclusively on top-level consumer routes.
"use client";

import { Home, Receipt, User, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { LinkPendingPulse } from "@/components/ui";
import { routes } from "@/config/routes";
import { MobileAccountSheet } from "@/features/navigation/mobile-account-sheet";
import { cn } from "@/lib/utils/cn";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";

export interface MobileBottomNavProps {
  /** Whether the visitor holds an authenticated session. */
  readonly isAuthenticated: boolean;
  /** Signed-in full name shown inside the account sheet. */
  readonly userName?: string | null | undefined;
  /** Signed-in email shown inside the account sheet. */
  readonly userEmail?: string | null | undefined;
  /** Active database-verified roles controlling portal shortcuts inside the sheet. */
  readonly roles?: readonly MarketplaceAccountRole[] | undefined;
}

const TOP_LEVEL_MOBILE_NAV_ROUTES: ReadonlySet<string> = new Set([
  routes.public.home,
  routes.public.kitchens,
  routes.customer.orders,
  routes.customer.subscriptions,
]);

/**
 * Returns `true` exclusively on top-level consumer tab routes (`/`, `/kitchens`, `/orders`,
 * `/subscriptions`) so deep action flows (`/kitchens/[slug]`, `/checkout`, `/support`, legal)
 * keep the bottom edge clear for sticky action bars.
 */
export function isTopLevelMobileNavRoute(pathname: string): boolean {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return TOP_LEVEL_MOBILE_NAV_ROUTES.has(normalized);
}

const MOBILE_TABS = [
  { id: "home", label: "Home", href: routes.public.home, icon: Home },
  { id: "kitchens", label: "Kitchens", href: routes.public.kitchens, icon: UtensilsCrossed },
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

/**
 * Route-aware glassmorphic bottom navigation bar (`lg:hidden`) respecting safe-area bottom insets
 * and rendering a Vaul `BottomSheet` for signed-in addresses, role switchers, and Sign Out.
 */
export function MobileBottomNav({
  isAuthenticated,
  userName,
  userEmail,
  roles = [],
}: MobileBottomNavProps) {
  const pathname = usePathname() ?? routes.public.home;
  const [sheetOpen, setSheetOpen] = useState(false);

  if (!isTopLevelMobileNavRoute(pathname)) {
    return null;
  }

  const isAccountActive =
    pathname === routes.customer.subscriptions ||
    pathname === routes.customer.addresses ||
    pathname.startsWith(`${routes.auth.login}/`) ||
    pathname === routes.auth.login ||
    pathname === routes.auth.signup;

  return (
    <>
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

          {isAuthenticated ? (
            <button
              type="button"
              aria-expanded={sheetOpen}
              onClick={() => setSheetOpen(true)}
              className={cn(
                TAB_ITEM_CLASS,
                isAccountActive || sheetOpen
                  ? "text-primary font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              )}
            >
              {isAccountActive || sheetOpen ? <ActiveTabIndicator /> : null}
              <User aria-hidden="true" className="size-4" />
              <span>Account</span>
            </button>
          ) : (
            <Link
              href={routes.auth.login}
              aria-current={isAccountActive ? "page" : undefined}
              className={cn(
                TAB_ITEM_CLASS,
                isAccountActive
                  ? "text-primary font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              )}
            >
              {isAccountActive ? <ActiveTabIndicator /> : null}
              <LinkPendingPulse />
              <User aria-hidden="true" className="size-4" />
              <span>Account</span>
            </Link>
          )}
        </nav>
      </div>

      {isAuthenticated ? (
        <MobileAccountSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          userName={userName}
          userEmail={userEmail}
          roles={roles}
        />
      ) : null}
    </>
  );
}
