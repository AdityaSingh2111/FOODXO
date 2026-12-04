// src/app/admin/support/page.tsx
// Non-indexed AAL2 Admin Support & Dispute Resolution Console (/admin/support).
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AdminSupportQueue } from "@/features/admin/admin-support-queue";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { listAdminSupportQueue } from "@/server/domains/operations/support.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Support & Dispute Queue",
  description: "Resolve authenticated customer order delays and refund disputes under AAL2 MFA.",
  canonicalPath: routes.admin.support,
  noIndex: true,
});

/** AAL2 Admin Support Resolution Console (`/admin/support`). */
export default async function AdminSupportPage() {
  const result = await loadProtectedSsr(() => listAdminSupportQueue(), {
    context: "admin.support",
    loginNextPath: routes.admin.support,
    mfaNextPath: routes.admin.support,
  });

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load support desk queue"
        description="We could not retrieve support tickets right now. Please try again."
        homeHref={routes.admin.dashboard}
        homeLabel="Admin overview"
      />
    );
  }

  return <AdminSupportQueue initialTickets={result.data} />;
}
