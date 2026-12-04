// src/app/admin/broadcasts/page.tsx
// Non-indexed AAL2 Admin Manual Broadcast Console (/admin/broadcasts).
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AdminBroadcastComposer } from "@/features/admin/admin-broadcast-composer";
import { AdminBroadcastHistory } from "@/features/admin/admin-broadcast-history";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { getAdminBroadcastConsoleData } from "@/server/domains/notifications/broadcasts.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Broadcasts",
  description: "Send targeted in-app and Web Push broadcasts to opted-in customers and home chefs.",
  canonicalPath: routes.admin.broadcasts,
  noIndex: true,
});

/** Admin Broadcast Console route (`/admin/broadcasts`), enforced by `AdminPortalLayout` + `aal2`. */
export default async function AdminBroadcastsPage() {
  const result = await loadProtectedSsr(() => getAdminBroadcastConsoleData(), {
    context: "admin.broadcasts",
    loginNextPath: routes.admin.broadcasts,
    mfaNextPath: routes.admin.broadcasts,
  });

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load broadcasts console"
        description="We could not load recent broadcast campaigns or localities right now. Please try again."
        homeHref={routes.admin.dashboard}
        homeLabel="Admin overview"
      />
    );
  }

  const data = result.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight">
          Broadcasts
        </h1>
        <p className="text-text-secondary mt-1 text-sm">
          Compose targeted announcements for marketing-opted users, active tiffin subscribers, or
          approved home chefs.
        </p>
      </div>

      <AdminBroadcastComposer localities={data.localities} />
      <AdminBroadcastHistory campaigns={data.campaigns} />
    </div>
  );
}
