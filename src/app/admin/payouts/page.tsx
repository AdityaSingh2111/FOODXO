// src/app/admin/payouts/page.tsx
// Non-indexed AAL2 Admin chef payout settlement batches and disbursement page (/admin/payouts).
import { routes } from "@/config/routes";
import { AdminPayoutsView } from "@/features/admin/admin-payouts-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getIstDateString } from "@/lib/utils/time";
import { listAdminPayoutOverview } from "@/server/domains/settlements/payouts.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Chef Payout Settlements",
  description:
    "Create period settlement batches and record verified NEFT/UPI kitchen payouts under AAL2 MFA.",
  canonicalPath: routes.admin.payouts,
  noIndex: true,
});

function getIstMonthRange(): { readonly start: string; readonly end: string } {
  const istNow = getIstDateString();
  return { start: `${istNow.slice(0, 8)}01`, end: istNow };
}

/** AAL2 Admin Chef Payout Settlement Console (`/admin/payouts`). */
export default async function AdminPayoutsPage() {
  const overview = await listAdminPayoutOverview();
  const range = getIstMonthRange();

  return (
    <AdminPayoutsView
      initialOverview={overview}
      defaultPeriodStart={range.start}
      defaultPeriodEnd={range.end}
    />
  );
}
