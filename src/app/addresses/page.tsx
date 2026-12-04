// src/app/addresses/page.tsx
// Non-indexed authenticated customer delivery address management page.
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AddressManager } from "@/features/identity/address-manager";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { listCurrentUserAddresses } from "@/server/domains/identity/identity.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Saved addresses",
  description: "Manage saved delivery addresses for neighbourhood meal orders.",
  canonicalPath: routes.customer.addresses,
  noIndex: true,
});

/**
 * Authenticated customer address book route (`/addresses`).
 */
export default async function AddressesPage() {
  await requireAuthenticatedUser(routes.customer.addresses);

  const result = await loadProtectedSsr(
    () => Promise.all([listCurrentUserAddresses(), listActiveLocalities().catch(() => [])]),
    {
      context: "customer.addresses",
      loginNextPath: routes.customer.addresses,
    }
  );

  if (!result.ok) {
    return (
      <AuthenticatedMarketplaceShell
        chromeMode="transactional"
        mobileHeader={{
          title: "Saved Addresses",
          backHref: routes.public.home,
          backLabel: "Back to home",
          showAccount: false,
        }}
      >
        <SsrLoadFallback
          kind={result.kind}
          title={
            result.kind === "forbidden" ? "Account access unavailable" : "Unable to load addresses"
          }
          description={
            result.kind === "forbidden"
              ? "Your account profile is inactive or pending verification. Contact support if you need help."
              : "We could not load your saved delivery addresses right now. Please try again."
          }
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const [addressesRaw, localitiesRaw] = result.data;

  const addresses = addressesRaw.map((addr) => ({
    id: addr.id,
    localityId: addr.locality_id,
    label: addr.label,
    recipientName: addr.recipient_name,
    recipientPhone: addr.recipient_phone,
    line1: addr.line1,
    line2: addr.line2,
    landmark: addr.landmark,
    pincode: addr.pincode,
  }));

  const localities = localitiesRaw.map((loc) => ({
    id: loc.id,
    name: loc.name,
    city: loc.city,
  }));

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="transactional"
      mobileHeader={{
        title: "Saved Addresses",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: false,
      }}
    >
      <AddressManager initialAddresses={addresses} localities={localities} />
    </AuthenticatedMarketplaceShell>
  );
}
