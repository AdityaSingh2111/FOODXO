// src/features/navigation/with-marketplace-shell.tsx
// Server wrapper resolving optional session roles, active localities, and veg-mode cookie for MarketplaceShell.
import { cookies } from "next/headers";

import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import { getOptionalNavigationSession } from "@/server/auth/session";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";
import { getOptionalCustomerActiveOrder } from "@/server/domains/orders/customer-order-tracker.service";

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
 * Async Server Component helper wiring live localities, resolved cookie location, and optional
 * session roles into `MarketplaceShell` without exposing server modules to client routes.
 */
export async function AuthenticatedMarketplaceShell({
  localities: providedLocalities,
  activeLocalitySlug,
  locationLabel,
  initialSearchQuery,
  chromeMode,
  mobileHeader,
  hasStickyActionBar,
  children,
}: AuthenticatedMarketplaceShellProps) {
  const [session, localitiesRaw, resolvedCookieLocation, cookieStore] = await Promise.all([
    getOptionalNavigationSession(),
    providedLocalities ? Promise.resolve(null) : listActiveLocalities().catch(() => []),
    locationLabel ? Promise.resolve(null) : resolveDiscoveryLocation().catch(() => null),
    cookies().catch(() => null),
  ]);

  const activeOrder = session ? await getOptionalCustomerActiveOrder().catch(() => null) : null;
  const initialLocationLabel = locationLabel ?? resolvedCookieLocation?.areaLabel;
  const initialVegMode = parseVegModeCookie(cookieStore?.get(VEG_MODE_COOKIE_NAME)?.value);

  const localities: readonly HeaderLocalityOption[] =
    providedLocalities ??
    (localitiesRaw ?? []).map((loc) => ({
      id: loc.id,
      slug: loc.slug,
      name: loc.name,
    }));

  return (
    <MarketplaceShell
      isAuthenticated={session !== null}
      userId={session?.userId ?? null}
      userName={session?.fullName ?? null}
      userEmail={session?.email ?? null}
      roles={session?.roles ?? []}
      localities={localities}
      activeLocalitySlug={activeLocalitySlug}
      initialLocationLabel={initialLocationLabel}
      initialSearchQuery={initialSearchQuery}
      activeOrder={activeOrder}
      initialVegMode={initialVegMode}
      chromeMode={chromeMode}
      mobileHeader={mobileHeader}
      hasStickyActionBar={hasStickyActionBar}
    >
      {children}
    </MarketplaceShell>
  );
}
