// src/app/admin/localities/page.tsx
// Non-indexed AAL2 Admin Service Localities management route (/admin/localities).
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { LocalityManager } from "@/features/admin/locality-manager";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { listAdminLocalities } from "@/server/domains/localities/localities.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Service Localities",
  description:
    "Add, update, and activate neighbourhood service zones and PIN codes for discovery and onboarding.",
  canonicalPath: routes.admin.localities,
  noIndex: true,
});

/** Admin Service Localities route (`/admin/localities`), guarded by `AdminPortalLayout` + `aal2` MFA. */
export default async function AdminLocalitiesPage() {
  const result = await loadProtectedSsr(() => listAdminLocalities(), {
    context: "admin.localities",
    loginNextPath: routes.admin.localities,
    mfaNextPath: routes.admin.localities,
  });

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load service localities"
        description="We could not retrieve neighbourhood zone configuration right now. Please try again."
        homeHref={routes.admin.dashboard}
        homeLabel="Admin overview"
      />
    );
  }

  const rows = result.data;

  return (
    <LocalityManager
      initialLocalities={rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        city: row.city,
        stateName: row.state_name,
        pincodes: row.pincodes,
        isActive: row.is_active,
        updatedAt: row.updated_at,
      }))}
    />
  );
}
