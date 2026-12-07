// src/features/navigation/with-marketplace-shell.tsx
// Cookie-free public & streamed-session Server wrappers rendering static MarketplaceShell at once.
import { Suspense } from "react";

import {
  AsyncActiveOrderPill,
  AsyncCompactMobileAuth,
  AsyncDesktopHeaderAuth,
} from "@/features/navigation/async-shell-chrome";
import {
  ClientActiveOrderPill,
  ClientCompactMobileAuth,
  ClientDesktopHeaderAuth,
} from "@/features/navigation/client-shell-auth";
import {
  CompactMobileAuthSkeleton,
  HeaderAuthSkeleton,
} from "@/features/navigation/header-auth-controls";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { listCachedActiveLocalities } from "@/server/domains/localities/localities.service";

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
  /** Optional initial Pure Veg mode forwarded when already known on dynamic discovery routes. */
  initialVegMode?: boolean | undefined;
  /** Explicit mobile chrome mode governing header, footer, bottom tabs, and dock clearance. */
  chromeMode?: MobileChromeMode | undefined;
  /** Compact mobile header configuration (or `false` when the route renders its own top bar). */
  mobileHeader?: MobileHeaderConfig | false | undefined;
  /** Reserves bottom main clearance on transactional routes with a route-owned sticky CTA bar. */
  hasStickyActionBar?: boolean | undefined;
  /**
   * `"static"` eliminates all server `cookies()` calls for Static/ISR routes and hydrates
   * auth chrome client-side only when an auth cookie exists; `"streamed"` keeps cookie
   * checks inside granular `<Suspense>` slots.
   */
  sessionMode?: "static" | "streamed" | undefined;
  /** Page body rendered inside the shared editorial marketplace shell. */
  children: React.ReactNode;
}

/**
 * Resolves cookie-free cached localities once, then wires either client-hydrated Static/ISR
 * session chrome or `<Suspense>`-streamed server session chrome with zero root `cookies()` reads.
 */
export async function AuthenticatedMarketplaceShell({
  localities: providedLocalities,
  activeLocalitySlug,
  locationLabel,
  initialSearchQuery,
  initialVegMode = false,
  chromeMode = "discovery",
  mobileHeader,
  hasStickyActionBar,
  sessionMode = "streamed",
  children,
}: AuthenticatedMarketplaceShellProps) {
  const localitiesRaw = providedLocalities
    ? null
    : await listCachedActiveLocalities().catch(() => []);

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

  const isStaticShell = sessionMode === "static";
  const showMobileSlot = chromeMode !== "discovery" && mobileHeader !== false;

  const headerAuthSlot = isStaticShell ? (
    <ClientDesktopHeaderAuth showNotifications={showNotifications} />
  ) : (
    <Suspense fallback={<HeaderAuthSkeleton showNotifications={showNotifications} />}>
      <AsyncDesktopHeaderAuth showNotifications={showNotifications} />
    </Suspense>
  );

  const mobileAuthSlot = showMobileSlot ? (
    isStaticShell ? (
      <ClientCompactMobileAuth
        showNotifications={showNotifications}
        showAccount={showCompactAccount}
      />
    ) : (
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
    )
  ) : undefined;

  const activeOrderSlot = showNotifications ? (
    isStaticShell ? (
      <ClientActiveOrderPill enabled />
    ) : (
      <Suspense fallback={null}>
        <AsyncActiveOrderPill enabled />
      </Suspense>
    )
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
      initialLocationLabel={locationLabel}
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

/**
 * Cookie-free Static/ISR shell wrapper for public editorial, policy, support, and storefront pages.
 */
export async function PublicMarketplaceShell(
  props: Omit<AuthenticatedMarketplaceShellProps, "sessionMode">
) {
  return <AuthenticatedMarketplaceShell {...props} sessionMode="static" />;
}
