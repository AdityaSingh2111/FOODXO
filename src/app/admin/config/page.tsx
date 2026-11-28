// src/app/admin/config/page.tsx
// Non-indexed AAL2 Admin centralised runtime_configs governance route (/admin/config).
import { routes } from "@/config/routes";
import { RuntimeConfigManager } from "@/features/admin/runtime-config-manager";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getAdminRuntimeConfigs } from "@/server/domains/operations/operations.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Runtime Configuration",
  description: "Inspect and update centrally governed platform thresholds with audit trails.",
  canonicalPath: routes.admin.config,
  noIndex: true,
});

/**
 * Admin runtime configuration route (`/admin/config`).
 */
export default async function AdminRuntimeConfigPage() {
  const rows = await getAdminRuntimeConfigs();

  return (
    <RuntimeConfigManager
      initialConfigs={rows.map((row) => ({
        key: row.key,
        value: row.value,
        isPublic: row.is_public,
        updatedAt: row.updated_at,
      }))}
    />
  );
}
