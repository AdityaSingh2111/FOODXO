// src/app/admin/promos/page.tsx
// Non-indexed AAL2 Admin Promo Code Management & anti-fraud budget console (`/admin/promos`).
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AdminPromosManager } from "@/features/admin/admin-promos-manager";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { listAdminPromos } from "@/server/domains/payments/promos.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Admin Promos",
  description: "Manage capped promotional campaigns, referral reward codes, and redemptions.",
  canonicalPath: routes.admin.promos,
  noIndex: true,
});

/** Renders AAL2 Admin Promo management route. */
export default async function AdminPromosPage() {
  const result = await loadProtectedSsr(() => listAdminPromos(), {
    context: "admin.promos",
    loginNextPath: routes.admin.promos,
    mfaNextPath: routes.admin.promos,
  });

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load promo campaigns"
        description="We could not retrieve promotional codes right now. Please try again."
        homeHref={routes.admin.dashboard}
        homeLabel="Admin overview"
      />
    );
  }

  const promos = result.data;

  return (
    <div className="space-y-4">
      <header>
        <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight">
          Promo Codes &amp; Budgets
        </h1>
        <p className="text-text-secondary text-sm">
          Create capped discounts absorbed from platform margin with anti-fraud first-order
          controls.
        </p>
      </header>

      <section aria-labelledby="admin-promos-heading" className="space-y-4">
        <h2 id="admin-promos-heading" className="sr-only">
          Manage promo campaigns
        </h2>
        <AdminPromosManager initialPromos={promos} />
      </section>
    </div>
  );
}
