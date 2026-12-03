// src/features/admin/admin-ops-overview.tsx
// Live Ops Command Center UI presenting daily meal pulse KPIs and urgent verification jump links.
import {
  CalendarCheck2,
  CreditCard,
  Landmark,
  LifeBuoy,
  MapPin,
  MapPinned,
  RotateCcw,
  Settings,
  ShieldCheck,
  Users,
  Utensils,
} from "lucide-react";
import Link from "next/link";

import { Badge, Button, Card, CardContent, CardDescription, CardHeader } from "@/components/ui";
import { routes } from "@/config/routes";
import { FailedOutboxCard } from "@/features/admin/failed-outbox-card";
import { FailedWebhooksCard } from "@/features/admin/failed-webhooks-card";
import { cn } from "@/lib/utils/cn";
import { formatIstServiceDate } from "@/lib/utils/ist-format";

import type { AdminOpsOverviewView } from "./admin-ops.types";

export interface AdminOpsOverviewProps {
  readonly summary: AdminOpsOverviewView;
}

/** Displays live Today IST operational KPIs and AAL2 verification queues for admin teams. */
export function AdminOpsOverview({ summary }: AdminOpsOverviewProps) {
  const pendingVerificationUpdates = summary.pendingVerificationRequests ?? 0;
  const totalPartnersPending = summary.pendingPartnerApplications + pendingVerificationUpdates;
  const partnersSub =
    pendingVerificationUpdates > 0
      ? `${summary.pendingPartnerApplications} new · ${pendingVerificationUpdates} updates`
      : "Applications awaiting verification";

  const kpiCards = [
    {
      label: "Active Tiffins",
      value: summary.activeSubscriptions,
      sub: "Recurring active plans",
      icon: CalendarCheck2,
      href: routes.admin.payments,
      urgent: false,
    },
    {
      label: "Today's Meals",
      value: `${summary.todayMealsDelivered} / ${summary.todayMealsScheduled}`,
      sub: `${summary.todayMealsSkipped} skipped · ${summary.todaySingleOrders} single orders`,
      icon: Utensils,
      href: routes.admin.payments,
      urgent: false,
    },
    {
      label: "Pending Payments",
      value: summary.pendingPaymentsTotal,
      sub: `${summary.pendingOrderUtrs} orders · ${summary.pendingSubscriptionUtrs} tiffins`,
      icon: CreditCard,
      href: routes.admin.payments,
      urgent: summary.pendingPaymentsTotal > 0,
    },
    {
      label: "Chef KYC Queue",
      value: totalPartnersPending,
      sub: partnersSub,
      icon: Users,
      href: routes.admin.partners,
      urgent: totalPartnersPending > 0,
    },
    {
      label: "Demand Radar",
      value: summary.totalDemandPings,
      sub: "Unserved GPS expansion requests",
      icon: MapPin,
      href: routes.admin.demand,
      urgent: summary.totalDemandPings > 0,
    },
  ] as const;

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
        <div className="space-y-0.5 sm:space-y-1">
          <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
            Live Ops Command Center
          </h1>
          <p className="text-text-secondary hidden text-sm sm:block">
            {formatIstServiceDate(summary.todayIst)} IST operational snapshot across tiffins,
            payments, KYC onboarding, and neighbourhood demand.
          </p>
        </div>
        <Badge variant="success" className="hidden gap-1.5 md:inline-flex">
          <ShieldCheck aria-hidden="true" className="size-3.5" />
          <span>AAL2 MFA Verified</span>
        </Badge>
      </header>

      <section aria-labelledby="admin-pulse-heading" className="space-y-2.5 sm:space-y-3">
        <h2
          id="admin-pulse-heading"
          className="font-display text-text-primary sr-only text-lg font-bold sm:not-sr-only"
        >
          Today&apos;s Live Pulse
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
          {kpiCards.map(({ label, value, sub, icon: Icon, href, urgent }) => (
            <Card
              key={label}
              className={cn(
                "flex flex-col justify-between",
                urgent && "border-warning/45 bg-warning-bg/30"
              )}
            >
              <CardHeader className="space-y-1 pb-2">
                <div className="flex items-center justify-between gap-1.5">
                  <CardDescription className="truncate font-medium">{label}</CardDescription>
                  {urgent ? (
                    <Badge variant="warning" className="shrink-0">
                      Action
                    </Badge>
                  ) : (
                    <Icon aria-hidden="true" className="text-text-secondary size-4 shrink-0" />
                  )}
                </div>
                <p
                  className={cn(
                    "font-display text-2xl font-bold tabular-nums",
                    urgent ? "text-warning" : "text-text-primary"
                  )}
                >
                  {value}
                </p>
              </CardHeader>
              <CardContent className="space-y-2 pt-0">
                <p className="text-text-secondary text-xs leading-snug">{sub}</p>
                <Link
                  href={href}
                  className="text-text-link hover:text-primary-hover inline-flex min-h-[var(--control-hit-size)] items-center text-xs font-semibold hover:underline"
                >
                  View details →
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="admin-actions-heading"
        className="border-border-subtle bg-surface hidden space-y-3 rounded-[var(--card-radius)] border p-5 md:block"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="admin-actions-heading"
            className="font-display text-text-primary text-base font-bold"
          >
            Action Needed
          </h2>
          {summary.hasActionNeeded ? (
            <Badge variant="warning">Attention required</Badge>
          ) : (
            <Badge variant="success">All queues clear</Badge>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button asChild size="md">
            <Link href={routes.admin.payments}>
              <CreditCard aria-hidden="true" className="size-4" />
              <span>Review Payments ({summary.pendingPaymentsTotal})</span>
            </Link>
          </Button>
          <Button asChild variant="secondary" size="md">
            <Link href={routes.admin.partners}>
              <Users aria-hidden="true" className="size-4" />
              <span>Review Chef KYC ({totalPartnersPending})</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.admin.demand}>
              <MapPin aria-hidden="true" className="size-4" />
              <span>View Demand Areas ({summary.totalDemandPings})</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.admin.refunds}>
              <RotateCcw aria-hidden="true" className="size-4" />
              <span>Manual Refunds ({summary.pendingRefunds})</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.admin.payouts}>
              <Landmark aria-hidden="true" className="size-4" />
              <span>Chef Payouts</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.admin.localities}>
              <MapPinned aria-hidden="true" className="size-4" />
              <span>Manage Localities</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.admin.support}>
              <LifeBuoy aria-hidden="true" className="size-4" />
              <span>Support Desk</span>
            </Link>
          </Button>
          <Button asChild variant="ghost" size="md">
            <Link href={routes.admin.config}>
              <Settings aria-hidden="true" className="size-4" />
              <span>Runtime Config</span>
            </Link>
          </Button>
        </div>
      </section>

      <FailedWebhooksCard
        count={summary.failedWebhookCount ?? 0}
        events={summary.failedWebhooks ?? []}
      />
      <FailedOutboxCard
        count={summary.failedOutboxCount ?? 0}
        items={summary.failedOutboxItems ?? []}
      />
    </div>
  );
}
