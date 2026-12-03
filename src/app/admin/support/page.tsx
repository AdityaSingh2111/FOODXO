// src/app/admin/support/page.tsx
// Non-indexed AAL2 Admin Support & Dispute Resolution Console (/admin/support).
import { routes } from "@/config/routes";
import { AdminSupportQueue } from "@/features/admin/admin-support-queue";
import { buildPageMetadata } from "@/lib/seo/metadata";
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
  const tickets = await listAdminSupportQueue();
  return <AdminSupportQueue initialTickets={tickets} />;
}
