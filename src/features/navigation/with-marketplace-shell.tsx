// src/features/navigation/with-marketplace-shell.tsx
// Non-blocking Server wrapper streaming session chrome via Suspense while public shell flushes at once.
import { cookies } from "next/headers";
import { Suspense } from "react";

import {
  AsyncActiveOrderPill,
  AsyncCompactMobileAuth,
  AsyncDesktopHeaderAuth,
} from "@/features/navigation/async-shell-chrome";
import {
  CompactMobileAuthSkeleton,
  HeaderAuthSkeleton,
} from "@/features/navigation/header-auth-controls";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { hasSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import { listCachedActiveLocalities } from "@/server/domains/localities/localities.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";

import type { HeaderLocalityOption } from "@/features/navigation/marketplace-header";
import type { MobileChromeMode, MobileHeaderConfig } from "@/features/navigation/marketplace-shell";

export interface AuthenticatedMarketplaceShellProps {
  /** Pre-loaded active localities to avoid redundant DB queries on cached discovery pages. */
  localities?: readonly HeaderLocalityOption[] | undefined;
  /** Active locality slug pre-selected in the header selector on filtered discovery pages. */
  activeLocalitySlug?: string | undefined;
  /** Optional pre-resolved location label passed by SSR discovery routes. */
  locationLabel?: string | undefined;
  /** Optional SSR `?q=` search query forwarded to the header search bar on `/kitchens`. */
  initialSearchQuery?: string | undefined;
  /** Explicit mobile chrome mode governing header, footer, bottom tabs, and dock clearance. */
  chromeMode?: MobileChromeMode | undefined;
  /** Compact mobile header configuration (or `false` when the route renders its own top bar). */
  mobileHeader?: MobileHeaderConfig | false | undefined;
  /** Reserves bottom main clearance on transactional routes with a route-owned sticky CTA bar. */
  hasStickyActionBar?: boolean | undefined;
  /** Page body rendered inside the shared editorial marketplace shell. */
  children: React.ReactNode;
}

/**
 * Non-blocking Server Component wrapper resolving cached localities and local request cookies first,
 * then streaming optional authenticated header/tracker UI inside granular Suspense boundaries.
 */
export async function AuthenticatedMarketplaceShell({
  localities: providedLocalities,
  activeLocalitySlug,
  locationLabel,
  initialSearchQuery,
  chromeMode = "discovery",
  mobileHeader,
  hasStickyActionBar,
  children,
}: AuthenticatedMarketplaceShellProps) {
  const [localitiesRaw, resolvedCookieLocation, cookieStore] = await Promise.all([
    providedLocalities ? Promise.resolve(null) : listCachedActiveLocalities().catch(() => []),
    locationLabel ? Promise.resolve(null) : resolveDiscoveryLocation().catch(() => null),
    cookies().catch(() => null),
  ]);

  const hasAuthCookie = hasSupabaseAuthCookie(cookieStore?.getAll() ?? []);
  const initialLocationLabel = locationLabel ?? resolvedCookieLocation?.areaLabel;
  const initialVegMode = parseVegModeCookie(cookieStore?.get(VEG_MODE_COOKIE_NAME)?.value);
  const showNotifications = chromeMode !== "transactional";
  const showCompactAccount =
    typeof mobileHeader === "object"
      ? (mobileHeader.showAccount ?? chromeMode !== "transactional")
      : chromeMode !== "transactional";

  const localities: readonly HeaderLocalityOption[] =
    providedLocalities ??
    (localitiesRaw ?? []).map((loc) => ({
      id: loc.id,
      slug: loc.slug,
      name: loc.name,
    }));

  const headerAuthSlot = hasAuthCookie ? (
    <Suspense fallback={<HeaderAuthSkeleton showNotifications={showNotifications} />}>
      <AsyncDesktopHeaderAuth showNotifications={showNotifications} />
    </Suspense>
  ) : undefined;

  const mobileAuthSlot =
    hasAuthCookie && chromeMode !== "discovery" && mobileHeader !== false ? (
      <Suspense
        fallback={
          <CompactMobileAuthSkeleton
            showBell={showNotifications}
            showAccount={showCompactAccount}
          />
        }
      >
        <AsyncCompactMobileAuth
          showNotifications={showNotifications}
          showAccount={showCompactAccount}
        />
      </Suspense>
    ) : undefined;

  const activeOrderSlot =
    hasAuthCookie && showNotifications ? (
      <Suspense fallback={null}>
        <AsyncActiveOrderPill enabled />
      </Suspense>
    ) : undefined;

  return (
    <MarketplaceShell
      isAuthenticated={false}
      userId={null}
      userName={null}
      userEmail={null}
      roles={[]}
      localities={localities}
      activeLocalitySlug={activeLocalitySlug}
      initialLocationLabel={initialLocationLabel}
      initialSearchQuery={initialSearchQuery}
      activeOrder={null}
      initialVegMode={initialVegMode}
      chromeMode={chromeMode}
      mobileHeader={mobileHeader}
      hasStickyActionBar={hasStickyActionBar}
      headerAuthSlot={headerAuthSlot}
      mobileAuthSlot={mobileAuthSlot}
      activeOrderSlot={activeOrderSlot}
    >
      {children}
    </MarketplaceShell>
  );
}
