// src/app/admin/page.tsx
// AAL2-protected Admin Live Ops Command Center (/admin) displaying Today IST KPIs and review queues.
import { routes } from "@/config/routes";
import { AdminOpsOverview } from "@/features/admin/admin-ops-overview";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getAdminOpsCommandSummary } from "@/server/domains/operations/admin-ops.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Live Ops Command Center",
  description:
    "Monitor live tiffin meals, pending UPI verifications, chef KYC onboarding, and demand areas.",
  canonicalPath: routes.admin.dashboard,
  noIndex: true,
});

/** Admin operations overview (`/admin`), guarded by `AdminPortalLayout` + `aal2` MFA. */
export default async function AdminOverviewPage() {
  const summary = await getAdminOpsCommandSummary();
  return <AdminOpsOverview summary={summary} />;
}
