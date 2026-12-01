// src/features/navigation/marketplace-shell.tsx
// Dual-shell customer layout switching public/discovery routes to MarketplaceHeader top navigation.
"use client";

import { Home, LogIn, LogOut, MapPin, Receipt, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandFooter } from "@/components/brand/brand-footer";
import { BrandLogo } from "@/components/brand/brand-logo";
import { OfflineGuardBanner } from "@/components/patterns";
import { Button, NavigationShell, SubmitButton } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { MarketplaceHeader } from "@/features/navigation/marketplace-header";
import { MobileBottomNav, isTopLevelMobileNavRoute } from "@/features/navigation/mobile-bottom-nav";
import { MobileFloatingCartBar } from "@/features/navigation/mobile-floating-cart-bar";
import { ActiveOrderPill } from "@/features/orders/active-order-pill";
import { cn } from "@/lib/utils/cn";
import { signOutAction } from "@/server/actions/auth.actions";

import type { NavigationItem } from "@/components/ui";
import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";
import type { HeaderLocalityOption } from "@/features/navigation/marketplace-header";
import type { ActiveOrderPillData } from "@/features/orders/active-order-pill";

export interface MarketplaceShellProps {
  /** Whether the visitor holds an authenticated Supabase SSR session. */
  isAuthenticated: boolean;
  /** Optional signed-in full name rendered in the account menu. */
  userName?: string | null | undefined;
  /** Optional signed-in email rendered in the account menu. */
  userEmail?: string | null | undefined;
  /** Live active roles determining Chef/Admin quick switchers. */
  roles?: readonly MarketplaceAccountRole[] | undefined;
  /** Active database localities rendered in the header locality selector. */
  localities?: readonly HeaderLocalityOption[] | undefined;
  /** Active locality slug pre-selected in the location picker. */
  activeLocalitySlug?: string | undefined;
  /** Optional SSR-resolved location label shown prior to client hydration. */
  initialLocationLabel?: string | undefined;
  /** Optional SSR-resolved `?q=` search query passed to HeaderSearchBar on `/kitchens`. */
  initialSearchQuery?: string | undefined;
  /** Navigation chrome mode; public/customer routes default to the editorial topbar. */
  layout?: "topbar" | "sidebar" | undefined;
  /** Optional floating slot rendered safely within the layout. */
  floatingSlot?: React.ReactNode | undefined;
  /** Optional customer active order rendered via floating tracker pill. */
  activeOrder?: ActiveOrderPillData | null | undefined;
  /** Optional SSR-resolved Pure Veg Mode boolean for the header switch. */
  initialVegMode?: boolean | undefined;
  /** Main scrollable page content. */
  children: React.ReactNode;
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === routes.public.home) {
    return pathname === routes.public.home;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Shared marketplace navigation shell using a full-bleed frosted-glass header for
 * public discovery & customer routes while keeping sidebar layouts isolated cleanly.
 */
export function MarketplaceShell({
  isAuthenticated,
  userName,
  userEmail,
  roles = [],
  localities = [],
  activeLocalitySlug,
  initialLocationLabel,
  initialSearchQuery,
  layout = "topbar",
  floatingSlot,
  activeOrder,
  initialVegMode = false,
  children,
}: MarketplaceShellProps) {
  const pathname = usePathname() ?? routes.public.home;
  const showMobileBottomNav = isTopLevelMobileNavRoute(pathname);

  if (layout === "sidebar") {
    const navItems: readonly NavigationItem[] = [
      {
        id: "home",
        label: "Explore",
        href: routes.public.home,
        icon: <Home className="size-4" />,
        isActive: isRouteActive(pathname, routes.public.home),
      },
      {
        id: "kitchens",
        label: "Kitchens",
        href: routes.public.kitchens,
        icon: <UtensilsCrossed className="size-4" />,
        isActive: isRouteActive(pathname, routes.public.kitchens),
      },
      {
        id: "orders",
        label: "Orders",
        href: routes.customer.orders,
        icon: <Receipt className="size-4" />,
        isActive: isRouteActive(pathname, routes.customer.orders),
      },
      {
        id: "addresses",
        label: "Addresses",
        href: routes.customer.addresses,
        icon: <MapPin className="size-4" />,
        isActive: isRouteActive(pathname, routes.customer.addresses),
      },
    ];

    const headerSlot = (
      <div className="flex items-center justify-between gap-3">
        <Link
          href={routes.public.home}
          aria-label={brandConfig.name}
          className="text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-2 rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <BrandLogo variant="full" size="sm" decorative />
        </Link>
        {isAuthenticated ? (
          <form action={signOutAction} className="shrink-0">
            <SubmitButton variant="ghost" size="md" aria-label="Sign out">
              <LogOut aria-hidden="true" className="size-4" />
            </SubmitButton>
          </form>
        ) : (
          <Button asChild variant="outline" size="md" className="shrink-0">
            <Link href={routes.auth.login}>
              <LogIn aria-hidden="true" className="size-4" />
              <span>Sign in</span>
            </Link>
          </Button>
        )}
      </div>
    );

    return (
      <NavigationShell
        navItems={navItems}
        headerSlot={headerSlot}
        footerSlot={<BrandFooter />}
        floatingSlot={floatingSlot}
      >
        <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
          <OfflineGuardBanner />
          {children}
        </div>
      </NavigationShell>
    );
  }

  return (
    <div className="bg-bg text-text-primary flex min-h-screen w-full flex-col">
      <MarketplaceHeader
        localities={localities}
        activeLocalitySlug={activeLocalitySlug}
        initialLocationLabel={initialLocationLabel}
        initialSearchQuery={initialSearchQuery}
        isAuthenticated={isAuthenticated}
        userName={userName}
        userEmail={userEmail}
        roles={roles}
        initialVegMode={initialVegMode}
      />

      <main
        id="main-content"
        className={cn(
          "mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 pt-3 sm:space-y-8 sm:px-6 lg:px-8 lg:pt-6 lg:pb-12",
          showMobileBottomNav ? "pb-28" : "pb-16"
        )}
      >
        <OfflineGuardBanner />
        {children}
      </main>

      <div
        data-testid="mobile-bottom-dock"
        className={cn(
          "pointer-events-none fixed inset-x-3 z-[var(--z-sticky)] flex flex-col gap-2 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-full lg:max-w-sm",
          showMobileBottomNav
            ? "bottom-[calc(4.5rem+env(safe-area-inset-bottom))]"
            : "bottom-[calc(0.75rem+env(safe-area-inset-bottom))]"
        )}
      >
        {floatingSlot ? (
          <div className="pointer-events-auto">{floatingSlot}</div>
        ) : (
          <>
            <ActiveOrderPill order={activeOrder} docked />
            <MobileFloatingCartBar enabled={showMobileBottomNav} docked />
          </>
        )}
      </div>

      <BrandFooter hasBottomNav={showMobileBottomNav} />

      <MobileBottomNav />
    </div>
  );
}
