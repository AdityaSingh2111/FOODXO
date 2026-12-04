// src/app/admin/demand/page.tsx
// Non-indexed AAL2 Admin GPS Demand Radar route (/admin/demand).
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { DemandRadarTable } from "@/features/admin/demand-radar-table";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { getDemandRadarReport } from "@/server/domains/operations/admin-ops.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "GPS Demand Radar",
  description:
    "Identify unserviceable neighbourhoods with highest customer tiffin waitlist demand.",
  canonicalPath: routes.admin.demand,
  noIndex: true,
});

/** Admin Demand Radar report (`/admin/demand`), guarded by `aal2` MFA. */
export default async function AdminDemandRadarPage() {
  const result = await loadProtectedSsr(() => getDemandRadarReport(), {
    context: "admin.demand",
    loginNextPath: routes.admin.demand,
    mfaNextPath: routes.admin.demand,
  });

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load GPS Demand Radar"
        description="We could not retrieve unserved area demand reports right now. Please try again."
        homeHref={routes.admin.dashboard}
        homeLabel="Admin overview"
      />
    );
  }

  return <DemandRadarTable report={result.data} />;
}
