// src/features/subscriptions/subscriptions-hub-content.tsx
// Responsive customer tiffin subscriptions list collapsing policy summary into <details> on < sm.
import { CalendarDays } from "lucide-react";
import Link from "next/link";

import { ResponsiveDetailsDisclosure } from "@/components/patterns";
import { Badge, Button, Card, CardContent, CardHeader, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import {
  PLAN_TIER_LABELS,
  SUBSCRIPTION_STATUS_META,
  TIFFIN_POLICY_SUMMARY,
  formatPlanCadenceLabel,
} from "@/features/subscriptions/types";
import { formatIstServiceDate } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";

import type {
  TiffinMealSlot,
  TiffinPlanType,
  TiffinServiceDays,
  TiffinSubscriptionStatus,
} from "@/lib/validation";

export interface CustomerSubscriptionListItemView {
  readonly id: string;
  readonly subscriptionNumber: string;
  readonly status: TiffinSubscriptionStatus;
  readonly planName: string;
  readonly planType: TiffinPlanType;
  readonly mealSlot: TiffinMealSlot;
  readonly serviceDays: TiffinServiceDays;
  readonly kitchenName: string;
  readonly remainingCredits: number;
  readonly totalCredits: number;
  readonly skipsUsed: number;
  readonly maxSkips: number;
  readonly validUntil: string;
  readonly totalPaise: number;
}

export interface SubscriptionsHubContentProps {
  readonly subscriptions: readonly CustomerSubscriptionListItemView[];
}

/**
 * Renders `/subscriptions` with hidden mobile duplicate chrome and collapsible `< sm` skip policy
 * so Card #1 appears immediately within the mobile fold.
 */
export function SubscriptionsHubContent({ subscriptions }: SubscriptionsHubContentProps) {
  return (
    <div className="-mt-1 space-y-2 sm:mt-0 sm:space-y-4 lg:space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-text-primary sr-only text-2xl font-bold tracking-tight sm:text-3xl lg:not-sr-only">
            My Tiffins
          </h1>
          <p className="text-text-secondary hidden text-sm sm:block">{TIFFIN_POLICY_SUMMARY}</p>
        </div>

        {subscriptions.length > 0 ? (
          <Button asChild variant="outline" size="md" className="hidden lg:inline-flex">
            <Link href={routes.public.kitchens}>Browse kitchens</Link>
          </Button>
        ) : null}
      </header>

      <ResponsiveDetailsDisclosure summary="How skips & meal credits work" className="sm:hidden">
        <p className="text-text-secondary text-xs leading-relaxed">{TIFFIN_POLICY_SUMMARY}</p>
      </ResponsiveDetailsDisclosure>

      {subscriptions.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-5" />}
          title="No tiffin plans yet"
          description="Choose a 3-Day Trial, Weekly, or Monthly plan from any verified kitchen to get started."
          action={
            <Button asChild size="md">
              <Link href={routes.public.kitchens}>Explore kitchens</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          {subscriptions.map((sub) => {
            const statusMeta = SUBSCRIPTION_STATUS_META[sub.status];
            const tierLabel = PLAN_TIER_LABELS[sub.planType];
            const remainingSkips = Math.max(0, sub.maxSkips - sub.skipsUsed);

            return (
              <Card key={sub.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-1.5 sm:space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-text-secondary font-mono text-xs font-medium">
                      {sub.subscriptionNumber}
                    </span>
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                  </div>
                  <div className="space-y-0.5">
                    <h2 className="font-display text-text-primary text-lg font-bold">
                      {sub.planName || tierLabel}
                    </h2>
                    <p className="text-text-secondary text-sm">
                      {sub.kitchenName} · <span className="capitalize">{sub.mealSlot}</span> ·{" "}
                      {formatPlanCadenceLabel(sub.serviceDays)}
                    </p>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 sm:space-y-4">
                  <div className="border-border-subtle bg-surface-muted grid grid-cols-2 gap-3 rounded-[var(--radius-md)] border p-3 text-xs">
                    <div>
                      <p className="text-text-secondary">Meal credits</p>
                      <p className="text-text-primary mt-0.5 font-semibold">
                        {sub.remainingCredits} / {sub.totalCredits} remaining
                      </p>
                    </div>
                    <div>
                      <p className="text-text-secondary">Skips &amp; validity</p>
                      <p className="text-text-primary mt-0.5 font-semibold">
                        {remainingSkips} / {sub.maxSkips} skips · Until{" "}
                        {formatIstServiceDate(sub.validUntil)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-text-primary text-base font-bold">
                      {formatInrFromPaise(sub.totalPaise)}
                    </span>
                    <Button asChild size="md" variant="outline">
                      <Link href={routes.customer.subscriptionDetail(sub.id)}>
                        {sub.status === "awaiting_payment" ? "Complete Payment" : "Manage Schedule"}
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
