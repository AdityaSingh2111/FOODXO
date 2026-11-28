// src/app/admin/page.tsx
// Non-indexed AAL2 Admin overview dashboard aggregating pending manual UPI and refund queues.
import { CreditCard, RotateCcw, Settings } from "lucide-react";
import Link from "next/link";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { routes } from "@/config/routes";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getAdminVerificationOverview } from "@/server/orchestrators/admin-ops.orchestrator";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Admin Overview",
  description:
    "Monitor pending manual UPI UTR verifications, manual refunds, and runtime settings.",
  canonicalPath: routes.admin.dashboard,
  noIndex: true,
});

/**
 * Admin operations dashboard (`/admin`), guarded by `AdminPortalLayout` + `getAdminVerificationOverview()` (`aal2`).
 */
export default async function AdminOverviewPage() {
  const overview = await getAdminVerificationOverview();

  const requestedRefunds = overview.pendingRefunds.filter((r) => r.status === "requested").length;
  const approvedRefunds = overview.pendingRefunds.filter((r) => r.status === "approved").length;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
          Operations overview
        </h1>
        <p className="text-text-secondary text-sm">
          AAL2 multi-factor session verified. Review settlement queues and manual refunds below.
        </p>
      </header>

      <section
        aria-labelledby="admin-overview-kpis-heading"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <h2 id="admin-overview-kpis-heading" className="sr-only">
          Verification and refund queue counts
        </h2>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <CardDescription>Pending Manual UPI UTRs</CardDescription>
            <CardTitle className="tabular-nums-currency text-3xl">
              {overview.pendingPayments.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Button asChild size="md" className="w-full">
              <Link href={routes.admin.payments}>
                <CreditCard aria-hidden="true" className="size-4" />
                <span>Open Manual UPI Queue</span>
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <CardDescription>
              Pending Manual Refunds ({requestedRefunds} requested · {approvedRefunds} approved)
            </CardDescription>
            <CardTitle className="tabular-nums-currency text-3xl">
              {overview.pendingRefunds.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="md" className="w-full">
              <Link href={routes.admin.refunds}>
                <RotateCcw aria-hidden="true" className="size-4" />
                <span>Open Manual Refunds</span>
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <CardDescription>Central Governance</CardDescription>
            <CardTitle className="text-xl">Runtime Config</CardTitle>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="md" className="w-full">
              <Link href={routes.admin.config}>
                <Settings aria-hidden="true" className="size-4" />
                <span>Manage thresholds</span>
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
