// src/app/admin/config/page.tsx
// Non-indexed AAL2 Admin centralised runtime_configs governance route (/admin/config).
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { RuntimeConfigManager } from "@/features/admin/runtime-config-manager";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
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
  const result = await loadProtectedSsr(() => getAdminRuntimeConfigs(), {
    context: "admin.config",
    loginNextPath: routes.admin.config,
    mfaNextPath: routes.admin.config,
  });

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load runtime configuration"
        description="We could not retrieve platform thresholds right now. Please try again."
        homeHref={routes.admin.dashboard}
        homeLabel="Admin overview"
      />
    );
  }

  const rows = result.data;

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
