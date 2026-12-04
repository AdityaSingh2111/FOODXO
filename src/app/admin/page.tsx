// src/app/admin/page.tsx
// AAL2-protected Admin Live Ops Command Center (/admin) displaying Today IST KPIs and review queues.
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AdminOpsOverview } from "@/features/admin/admin-ops-overview";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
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
  const result = await loadProtectedSsr(() => getAdminOpsCommandSummary(), {
    context: "admin.overview",
    loginNextPath: routes.admin.dashboard,
    mfaNextPath: routes.admin.dashboard,
  });

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load Admin Command Center"
        description="A temporary query error prevented loading live operations KPIs. Please retry."
        homeHref={routes.admin.dashboard}
        homeLabel="Reload overview"
      />
    );
  }

  return <AdminOpsOverview summary={result.data} />;
}
