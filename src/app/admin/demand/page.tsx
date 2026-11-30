// src/app/admin/demand/page.tsx
// Non-indexed AAL2 Admin GPS Demand Radar route (/admin/demand).
import { routes } from "@/config/routes";
import { DemandRadarTable } from "@/features/admin/demand-radar-table";
import { buildPageMetadata } from "@/lib/seo/metadata";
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
  const report = await getDemandRadarReport();
  return <DemandRadarTable report={report} />;
}
