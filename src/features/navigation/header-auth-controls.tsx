// src/features/navigation/header-auth-controls.tsx
// Client cluster & CLS-safe skeletons binding streamed SSR session identity into navigation chrome.
"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import { routes } from "@/config/routes";
import { HeaderAccountMenu } from "@/features/navigation/header-account-menu";
import { MobileAccountTrigger } from "@/features/navigation/mobile-account-trigger";
import { isDiscoveryCartRoute } from "@/features/navigation/mobile-bottom-nav";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { ActiveOrderPill } from "@/features/orders/active-order-pill";
import { hasSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { useOAuthCartDraftSync } from "@/lib/cart/local-cart-sync";
import { useSessionCartSummary } from "@/lib/cart/session-cart";

import type { MarketplaceAccountRole } from "@/features/navigation/header-account-menu";
import type { ActiveOrderPillData } from "@/features/orders/active-order-pill";

interface HeaderUiState {
  readonly collapsed: boolean;
  readonly accountOpen: boolean;
  readonly onAccountOpenChange: (open: boolean) => void;
}

const HeaderUiContext = createContext<HeaderUiState>({
  collapsed: false,
  accountOpen: false,
  onAccountOpenChange: () => {},
});

/** Exposes reactive scroll-collapse and mobile-sheet open state to streamed auth clusters. */
export const HeaderUiProvider = HeaderUiContext.Provider;

export interface StreamedAuthClusterProps {
  readonly isAuthenticated: boolean;
  readonly userId: string | null;
  readonly userName: string | null;
  readonly userEmail: string | null;
  readonly roles: readonly MarketplaceAccountRole[];
  readonly showNotifications: boolean;
}

function hasDocumentSupabaseAuthCookie(): boolean {
  if (typeof document === "undefined" || !document.cookie) {
    return false;
  }
  const cookies = document.cookie
    .split(";")
    .map((part) => part.split("=")[0]?.trim() ?? "")
    .filter((name) => name.length > 0)
    .map((name) => ({ name }));
  return hasSupabaseAuthCookie(cookies);
}

/**
 * Refreshes cached RSC header props when restored from browser bfcache or after auth cookies
 * are cleared on another route (e.g., deleted/revoked user navigating Back from `/auth/login`).
 */
function useStaleSessionRefresh(isAuthenticated: boolean): void {
  const router = useRouter();
  const hadAuthCookieRef = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) {
      hadAuthCookieRef.current = false;
      return;
    }

    if (hasDocumentSupabaseAuthCookie()) {
      hadAuthCookieRef.current = true;
    }

    function refreshIfStale(forceOnRestore: boolean) {
      if (forceOnRestore || (hadAuthCookieRef.current && !hasDocumentSupabaseAuthCookie())) {
        hadAuthCookieRef.current = hasDocumentSupabaseAuthCookie();
        router.refresh?.();
      }
    }

    const handlePageShow = (event: PageTransitionEvent) => refreshIfStale(event.persisted);
    const handleVisibilityOrPop = () => refreshIfStale(false);

    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("popstate", handleVisibilityOrPop);
    window.addEventListener("focus", handleVisibilityOrPop);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("popstate", handleVisibilityOrPop);
      window.removeEventListener("focus", handleVisibilityOrPop);
    };
  }, [isAuthenticated, router]);
}

/** Streamed auth controls rendered into `HeaderRightControls` around the non-blocking cart button. */
export function HeaderAuthCluster({
  isAuthenticated,
  userId,
  userName,
  userEmail,
  roles,
  showNotifications,
}: StreamedAuthClusterProps) {
  useOAuthCartDraftSync(isAuthenticated);
  useStaleSessionRefresh(isAuthenticated);
  const { collapsed, accountOpen, onAccountOpenChange } = useContext(HeaderUiContext);

  return (
    <>
      {isAuthenticated && userId && showNotifications ? (
        <div className="order-1">
          <NotificationBell userId={userId} collapsed={collapsed} />
        </div>
      ) : null}

      <div className="order-2 lg:hidden">
        <MobileAccountTrigger
          open={accountOpen}
          onOpenChange={onAccountOpenChange}
          isAuthenticated={isAuthenticated}
          userName={userName}
          userEmail={userEmail}
          roles={roles}
          collapsed={collapsed}
        />
      </div>

      <div className="order-4 hidden lg:block">
        <HeaderAccountMenu
          isAuthenticated={isAuthenticated}
          userName={userName}
          userEmail={userEmail}
          roles={roles}
        />
      </div>
    </>
  );
}

/** Streamed auth cluster mounted in `CompactMobileHeader` when mobile header is compact. */
export function CompactMobileAuthCluster({
  isAuthenticated,
  userId,
  userName,
  userEmail,
  roles,
  showAccount,
  showNotifications,
}: StreamedAuthClusterProps & { readonly showAccount: boolean }) {
  useOAuthCartDraftSync(isAuthenticated);
  useStaleSessionRefresh(isAuthenticated);
  const [accountOpen, setAccountOpen] = useState(false);

  return (
    <>
      {isAuthenticated && userId && showNotifications ? <NotificationBell userId={userId} /> : null}
      {showAccount ? (
        <MobileAccountTrigger
          open={accountOpen}
          onOpenChange={setAccountOpen}
          isAuthenticated={isAuthenticated}
          userName={userName}
          userEmail={userEmail}
          roles={roles}
        />
      ) : null}
    </>
  );
}

/** Client bridge preserving discovery-cart suppression rules when ActiveOrderPill streams via Suspense. */
export function ActiveOrderPillDockBridge({
  order,
  enabled,
}: {
  readonly order: ActiveOrderPillData | null;
  readonly enabled: boolean;
}) {
  const pathname = usePathname() ?? routes.public.home;
  const sessionCart = useSessionCartSummary();
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const suppressOnMobile = isDiscoveryCartRoute(normalized) && sessionCart.itemCount > 0;
  return (
    <ActiveOrderPill order={order} docked enabled={enabled} suppressOnMobile={suppressOnMobile} />
  );
}

/** Dimensionally accurate skeleton reserving desktop/mobile auth cluster widths during SSR streaming. */
export function HeaderAuthSkeleton({ showNotifications }: { readonly showNotifications: boolean }) {
  return (
    <div aria-hidden="true" className="contents">
      {showNotifications ? (
        <span className="bg-surface-muted order-1 size-[var(--control-hit-size)] shrink-0 animate-pulse rounded-full" />
      ) : null}
      <span className="bg-surface-muted order-2 size-[var(--control-hit-size)] shrink-0 animate-pulse rounded-full lg:hidden" />
      <span className="bg-surface-muted order-4 hidden h-[var(--control-hit-size)] w-24 shrink-0 animate-pulse rounded-[var(--radius-md)] lg:block" />
    </div>
  );
}

/** Dimensionally accurate mobile-only header auth skeleton reserving exact 44px controls. */
export function CompactMobileAuthSkeleton({
  showBell,
  showAccount,
}: {
  readonly showBell: boolean;
  readonly showAccount: boolean;
}) {
  return (
    <div aria-hidden="true" className="contents">
      {showBell ? (
        <span className="bg-surface-muted size-[var(--control-hit-size)] shrink-0 animate-pulse rounded-full" />
      ) : null}
      {showAccount ? (
        <span className="bg-surface-muted size-[var(--control-hit-size)] shrink-0 animate-pulse rounded-full" />
      ) : null}
    </div>
  );
}
