// src/features/navigation/with-marketplace-shell.tsx
// Server wrapper resolving optional session roles + active localities for MarketplaceHeader and shell.
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { getOptionalNavigationSession } from "@/server/auth/session";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { getOptionalCustomerActiveOrder } from "@/server/domains/orders/customer-order-tracker.service";

export interface AuthenticatedMarketplaceShellProps {
  /** Active locality slug pre-selected in the header selector on filtered discovery pages. */
  activeLocalitySlug?: string | undefined;
  /** Page body rendered inside the shared editorial marketplace shell. */
  children: React.ReactNode;
}

/**
 * Async Server Component helper wiring live localities and optional session roles
 * into `MarketplaceShell` without exposing server modules to client routes.
 */
export async function AuthenticatedMarketplaceShell({
  activeLocalitySlug,
  children,
}: AuthenticatedMarketplaceShellProps) {
  const [session, localitiesRaw] = await Promise.all([
    getOptionalNavigationSession(),
    listActiveLocalities().catch(() => []),
  ]);

  const activeOrder = session ? await getOptionalCustomerActiveOrder().catch(() => null) : null;

  const localities = localitiesRaw.map((loc) => ({
    id: loc.id,
    slug: loc.slug,
    name: loc.name,
  }));

  return (
    <MarketplaceShell
      isAuthenticated={session !== null}
      userEmail={session?.email ?? null}
      roles={session?.roles ?? []}
      localities={localities}
      activeLocalitySlug={activeLocalitySlug}
      activeOrder={activeOrder}
    >
      {children}
    </MarketplaceShell>
  );
}
