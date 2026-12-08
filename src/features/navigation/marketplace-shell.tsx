// src/features/navigation/marketplace-shell.tsx
// Dual-shell customer layout switching public/discovery routes to MarketplaceHeader top navigation.
"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

import { BrandFooter } from "@/components/brand/brand-footer";
import { OfflineGuardBanner } from "@/components/patterns/offline-guard-banner";
import { routes } from "@/config/routes";
import {
  CompactMobileHeader,
  resolveMainBottomPadding,
  resolveMobileHeaderConfig,
} from "@/features/navigation/compact-mobile-header";
import { MarketplaceHeader } from "@/features/navigation/marketplace-header";
import {
  MobileBottomNav,
  isDiscoveryCartRoute,
  isTopLevelMobileNavRoute,
} from "@/features/navigation/mobile-bottom-nav";
import { MobileFloatingCartBar } from "@/features/navigation/mobile-floating-cart-bar";
import { ActiveOrderPill } from "@/features/orders/active-order-pill";
import { useSessionCartSummary } from "@/lib/cart/session-cart";
import { useHasActiveFloatingDock } from "@/lib/ui/floating-dock-store";
import { cn } from "@/lib/utils/cn";

const MarketplaceSidebarShell = dynamic(
  () =>
    import("@/features/navigation/marketplace-sidebar-shell").then(
      (mod) => mod.MarketplaceSidebarShell
    ),
  { ssr: true, loading: () => null }
);

import type {
  MobileChromeMode,
  MobileHeaderConfig,
} from "@/features/navigation/compact-mobile-header";
import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";
import type { HeaderLocalityOption } from "@/features/navigation/marketplace-header";
import type { ActiveOrderPillData } from "@/features/orders/active-order-pill";

export type { MobileChromeMode, MobileHeaderConfig };

export interface MarketplaceShellProps {
  /** Whether the visitor holds an authenticated Supabase SSR session. */
  isAuthenticated: boolean;
  /** Optional signed-in auth/profile UUID powering real-time Bell subscriptions. */
  userId?: string | null | undefined;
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
  /** Explicit mobile chrome mode governing header, footer, bottom tabs, and dock clearance. */
  chromeMode?: MobileChromeMode | undefined;
  /** Compact mobile header configuration (or `false` when the route renders its own top bar). */
  mobileHeader?: MobileHeaderConfig | false | undefined;
  /** Reserves bottom main clearance on transactional routes with a route-owned sticky CTA bar. */
  hasStickyActionBar?: boolean | undefined;
  /** Optional streamed Suspense auth cluster for MarketplaceHeader. */
  headerAuthSlot?: React.ReactNode | undefined;
  /** Optional streamed Suspense auth cluster for CompactMobileHeader. */
  mobileAuthSlot?: React.ReactNode | undefined;
  /** Optional streamed Suspense ActiveOrderPill for floating dock. */
  activeOrderSlot?: React.ReactNode | undefined;
  /** Main scrollable page content. */
  children: React.ReactNode;
}

/**
 * Shared marketplace navigation shell coordinating 4 explicit mobile chrome modes (`discovery`,
 * `consumer-tab`, `transactional`, `editorial`) while preserving sticky desktop navigation.
 */
export function MarketplaceShell({
  isAuthenticated,
  userId,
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
  chromeMode = "discovery",
  mobileHeader,
  hasStickyActionBar = false,
  headerAuthSlot,
  mobileAuthSlot,
  activeOrderSlot,
  children,
}: MarketplaceShellProps) {
  const pathname = usePathname() ?? routes.public.home;
  const sessionCart = useSessionCartSummary();
  const hasActiveFloatingDock = useHasActiveFloatingDock();
  const normalizedPath =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const isDiscoveryMode = chromeMode === "discovery";
  const showMobileBottomNav =
    (isDiscoveryMode || chromeMode === "consumer-tab") && isTopLevelMobileNavRoute(normalizedPath);

  if (layout === "sidebar") {
    return (
      <MarketplaceSidebarShell
        pathname={pathname}
        isAuthenticated={isAuthenticated}
        floatingSlot={floatingSlot}
      >
        {children}
      </MarketplaceSidebarShell>
    );
  }

  const showFloatingCartBar = isDiscoveryMode && isDiscoveryCartRoute(normalizedPath);
  const isMobileCartBarVisible = showFloatingCartBar && sessionCart.itemCount > 0;
  const allowActiveOrderPill = chromeMode !== "transactional";
  const compactHeaderConfig =
    chromeMode === "discovery" ? null : resolveMobileHeaderConfig(chromeMode, mobileHeader);
  const mainBottomPadding = resolveMainBottomPadding(
    chromeMode,
    hasActiveFloatingDock,
    hasStickyActionBar || Boolean(floatingSlot)
  );
  const showFooter =
    chromeMode === "editorial" ||
    (isDiscoveryMode &&
      (normalizedPath === routes.public.home || normalizedPath === routes.public.kitchens));
  const showFloatingDock = chromeMode !== "transactional" || Boolean(floatingSlot);

  return (
    <div className="bg-bg text-text-primary flex min-h-screen w-full flex-col">
      <MarketplaceHeader
        localities={localities}
        activeLocalitySlug={activeLocalitySlug}
        initialLocationLabel={initialLocationLabel}
        initialSearchQuery={initialSearchQuery}
        isAuthenticated={isAuthenticated}
        userId={userId}
        showNotifications={chromeMode !== "transactional"}
        userName={userName}
        userEmail={userEmail}
        roles={roles}
        initialVegMode={initialVegMode}
        desktopOnly={!isDiscoveryMode}
        headerAuthSlot={headerAuthSlot}
      />

      {chromeMode !== "discovery" && compactHeaderConfig ? (
        <CompactMobileHeader
          mode={chromeMode}
          config={compactHeaderConfig}
          isAuthenticated={isAuthenticated}
          userId={userId}
          userName={userName}
          userEmail={userEmail}
          roles={roles}
          authSlot={mobileAuthSlot}
        />
      ) : null}

      <main
        id="main-content"
        className={cn(
          "mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 pt-3 sm:space-y-8 sm:px-6 lg:px-8 lg:pt-6",
          mainBottomPadding
        )}
      >
        <OfflineGuardBanner />
        {children}
      </main>

      {showFloatingDock ? (
        <div
          data-testid="mobile-bottom-dock"
          className={cn(
            "pointer-events-none fixed inset-x-3 z-[var(--z-sticky)] flex flex-col gap-2 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-full lg:max-w-sm",
            showMobileBottomNav
              ? "bottom-[calc(4.875rem+env(safe-area-inset-bottom))]"
              : "bottom-[calc(0.75rem+env(safe-area-inset-bottom))]"
          )}
        >
          {floatingSlot ? (
            <div className="pointer-events-auto">{floatingSlot}</div>
          ) : (
            <>
              {activeOrderSlot !== undefined ? (
                activeOrderSlot
              ) : (
                <ActiveOrderPill
                  order={activeOrder}
                  docked
                  enabled={allowActiveOrderPill}
                  suppressOnMobile={isMobileCartBarVisible}
                />
              )}
              <MobileFloatingCartBar enabled={showFloatingCartBar} docked />
            </>
          )}
        </div>
      ) : null}

      {showFooter ? (
        <BrandFooter
          hasBottomNav={false}
          className={chromeMode === "editorial" ? undefined : "hidden lg:block"}
        />
      ) : null}

      <MobileBottomNav enabled={isDiscoveryMode || chromeMode === "consumer-tab"} />
    </div>
  );
}
