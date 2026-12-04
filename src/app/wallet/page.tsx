// src/app/wallet/page.tsx
// Non-indexed authenticated `/wallet` passbook page displaying Platform Credits Wallet balances.
import { SsrLoadFallback } from "@/components/patterns";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { WalletPassbookView } from "@/features/wallet/wallet-passbook-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { getCustomerWalletPassbook } from "@/server/domains/payments/wallet.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: `${brandConfig.name} Credits`,
  description:
    "View non-expiring instant refund credits, promotional credits, and your passbook history.",
  canonicalPath: routes.customer.wallet,
  noIndex: true,
});

/** Authenticated `/wallet` customer credits passbook route. */
export default async function WalletPage() {
  await requireAuthenticatedUser(routes.customer.wallet);
  const result = await loadProtectedSsr(
    () => getCustomerWalletPassbook({ tab: "all", limit: 50 }),
    {
      context: "customer.wallet",
      loginNextPath: routes.customer.wallet,
    }
  );

  const mobileHeader = {
    title: `${brandConfig.name} Credits`,
    backHref: routes.public.home,
    backLabel: "Back to home",
    showAccount: true,
  } as const;

  if (!result.ok) {
    return (
      <AuthenticatedMarketplaceShell chromeMode="editorial" mobileHeader={mobileHeader}>
        <SsrLoadFallback
          kind={result.kind}
          title={
            result.kind === "forbidden" ? "Account access unavailable" : "Unable to load wallet"
          }
          description="We could not retrieve your credits balance right now. Please try again."
          homeHref={routes.public.home}
          homeLabel="Return home"
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  return (
    <AuthenticatedMarketplaceShell chromeMode="editorial" mobileHeader={mobileHeader}>
      <WalletPassbookView initialData={result.data} />
    </AuthenticatedMarketplaceShell>
  );
}
