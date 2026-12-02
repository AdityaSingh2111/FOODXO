// src/app/admin/localities/page.tsx
// Non-indexed AAL2 Admin Service Localities management route (/admin/localities).
import { routes } from "@/config/routes";
import { LocalityManager } from "@/features/admin/locality-manager";
import { buildPageMetadata } from "@/lib/seo/metadata";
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
  const rows = await listAdminLocalities();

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
