// src/features/discovery/async-discovery-personalization.tsx
// Async Server Components streaming reorder banners, favorites, saved addresses, and waitlist state.
import { Card } from "@/components/ui/card";
import { DiscoveryPersonalizationHydrator } from "@/features/discovery/discovery-personalization-context";
import { UnserviceableAreaCard } from "@/features/location/unserviceable-area-card";
import { ReorderBanner } from "@/features/orders/reorder-banner";
import { buildWaitlistAreaKey } from "@/lib/location/location-cookie";
import { getOptionalSessionUser } from "@/server/auth/session";
import { listOptionalUserFavoriteKitchenIds } from "@/server/domains/engagement/favorites.service";
import { listCurrentUserAddresses } from "@/server/domains/identity/identity.service";
import { hasUserRequestedLocationWaitlist } from "@/server/domains/location/location.service";
import { getLatestReorderBannerForOptionalUser } from "@/server/domains/orders/reorder.service";

/** Skeleton reserving exact `ReorderBanner` geometry (`p-4`, ~78px desktop height) without CLS. */
export function ReorderBannerSkeleton() {
  return (
    <Card
      aria-hidden="true"
      className="border-border-subtle/70 bg-surface-muted/50 flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center"
    >
      <div className="flex w-full min-w-0 items-center gap-3">
        <span className="bg-surface-muted size-10 shrink-0 animate-pulse rounded-full" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="bg-surface-muted h-3 w-28 animate-pulse rounded" />
          <div className="bg-surface-muted h-4 w-44 animate-pulse rounded" />
        </div>
      </div>
      <div className="bg-surface-muted h-10 w-full shrink-0 animate-pulse rounded-[var(--radius-md)] sm:w-32" />
    </Card>
  );
}

/** Skeleton matching `UnserviceableAreaCard` height during waitlist-status streaming. */
export function UnserviceableCardSkeleton() {
  return (
    <Card
      aria-hidden="true"
      className="border-border-subtle/70 bg-surface-muted/40 min-h-[168px] animate-pulse p-5 sm:p-6"
    />
  );
}

/** Streams signed-in customer's latest completed order banner independently of homepage hero/cards. */
export async function AsyncHomeReorderBanner() {
  let latestOrder = null;
  try {
    latestOrder = await getLatestReorderBannerForOptionalUser().catch(() => null);
  } catch {
    latestOrder = null;
  }
  return latestOrder ? <ReorderBanner latestOrder={latestOrder} /> : null;
}

/** Streams visitor auth flag + saved favorite kitchen IDs for public `/` and `/kitchens` grids. */
export async function AsyncDiscoveryPersonalization() {
  let isAuthenticated = false;
  let favoriteKitchenIds: readonly string[] = [];

  try {
    const [session, favoriteIds] = await Promise.all([
      getOptionalSessionUser().catch(() => null),
      listOptionalUserFavoriteKitchenIds().catch((): string[] => []),
    ]);
    isAuthenticated = session !== null;
    favoriteKitchenIds = favoriteIds;
  } catch {
    isAuthenticated = false;
    favoriteKitchenIds = [];
  }

  return (
    <DiscoveryPersonalizationHydrator
      value={{
        isAuthenticated,
        favoriteKitchenIds,
        canChefReply: false,
        customerAddresses: [],
      }}
    />
  );
}

/** Streams storefront-specific auth, favorites, chef-reply rights, and customer addresses. */
export async function AsyncStorefrontPersonalization({
  kitchenId,
  ownerProfileId,
}: {
  readonly kitchenId: string;
  readonly ownerProfileId: string;
}) {
  let isAuthenticated = false;
  let favoriteKitchenIds: readonly string[] = [];
  let canChefReply = false;
  let customerAddresses: {
    readonly id: string;
    readonly localityId: string;
    readonly label: string;
    readonly line1: string;
    readonly pincode: string;
    readonly isDefault: boolean;
  }[] = [];

  try {
    const [sessionUser, favoriteIds, addressesCandidate] = await Promise.all([
      getOptionalSessionUser().catch(() => null),
      listOptionalUserFavoriteKitchenIds().catch((): string[] => []),
      listCurrentUserAddresses().catch(() => []),
    ]);
    const rawAddresses = sessionUser ? addressesCandidate : [];
    isAuthenticated = sessionUser !== null;
    favoriteKitchenIds = favoriteIds.includes(kitchenId) ? [kitchenId] : [];
    canChefReply = Boolean(sessionUser && sessionUser.userId === ownerProfileId);
    customerAddresses = rawAddresses.map((addr) => ({
      id: addr.id,
      localityId: addr.locality_id,
      label: addr.label,
      line1: addr.line1,
      pincode: addr.pincode,
      isDefault: addr.is_default,
    }));
  } catch {
    isAuthenticated = false;
    favoriteKitchenIds = [];
    canChefReply = false;
    customerAddresses = [];
  }

  return (
    <DiscoveryPersonalizationHydrator
      value={{
        isAuthenticated,
        favoriteKitchenIds,
        canChefReply,
        customerAddresses,
      }}
    />
  );
}

/** Streams signed-in waitlist deduplication check for unserviceable GPS coordinates. */
export async function AsyncUnserviceableWaitlistCard({
  latitude,
  longitude,
  areaLabel,
  postalCode,
}: {
  readonly latitude: number;
  readonly longitude: number;
  readonly areaLabel: string;
  readonly postalCode: string | null;
}) {
  let userEmail: string | null = null;
  let initialRequested = false;

  try {
    const [session, hasWaitlistRequest] = await Promise.all([
      getOptionalSessionUser().catch(() => null),
      hasUserRequestedLocationWaitlist({ areaLabel, postalCode }).catch(() => false),
    ]);
    userEmail = session?.email ?? null;
    initialRequested = Boolean(session && hasWaitlistRequest);
  } catch {
    userEmail = null;
    initialRequested = false;
  }

  return (
    <UnserviceableAreaCard
      key={buildWaitlistAreaKey(areaLabel, postalCode)}
      latitude={latitude}
      longitude={longitude}
      areaLabel={areaLabel}
      postalCode={postalCode}
      userEmail={userEmail}
      initialRequested={initialRequested}
    />
  );
}
