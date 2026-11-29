// src/app/subscriptions/page.tsx
// Authenticated customer hub listing tiffin subscriptions with status, remaining credits, and links.
import { CalendarDays } from "lucide-react";
import Link from "next/link";

import { Badge, Button, Card, CardContent, CardHeader, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { PLAN_TIER_LABELS, SUBSCRIPTION_STATUS_META } from "@/features/subscriptions/types";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { formatIstServiceDate } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { listCustomerSubscriptionsForCurrentUser } from "@/server/domains/subscriptions/subscriptions.service";

import type { TiffinPlanType, TiffinSubscriptionStatus } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata = buildPageMetadata({
  title: "Your Tiffin Subscriptions",
  description: "Manage recurring Mon–Sat homestyle tiffin plans, UPI payments, and daily skips.",
  canonicalPath: routes.customer.subscriptions,
  noIndex: true,
});

function toStatus(raw: string): TiffinSubscriptionStatus {
  return raw in SUBSCRIPTION_STATUS_META ? (raw as TiffinSubscriptionStatus) : "awaiting_payment";
}

function toPlanType(raw: string | undefined): TiffinPlanType {
  return raw && raw in PLAN_TIER_LABELS ? (raw as TiffinPlanType) : "weekly_6d";
}

/** Customer tiffin subscriptions list hub with credit balances and quick action links. */
export default async function CustomerSubscriptionsPage() {
  await requireAuthenticatedUser(routes.customer.subscriptions);
  const subscriptions = await listCustomerSubscriptionsForCurrentUser();

  return (
    <AuthenticatedMarketplaceShell>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
            My Tiffins
          </h1>
          <p className="text-text-secondary text-sm">
            Mon–Sat home-cooked tiffin subscriptions. Skip meals anytime before cut-off for
            rollover.
          </p>
        </div>

        <Button asChild variant="outline" size="md">
          <Link href={routes.public.kitchens}>Browse kitchens</Link>
        </Button>
      </header>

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
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {subscriptions.map((sub) => {
            const statusMeta = SUBSCRIPTION_STATUS_META[toStatus(sub.status)];
            const tierLabel = PLAN_TIER_LABELS[toPlanType(sub.tiffin_plans?.plan_type)];

            return (
              <Card key={sub.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-text-secondary font-mono text-xs font-medium">
                      {sub.subscription_number}
                    </span>
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                  </div>
                  <div className="space-y-0.5">
                    <h2 className="font-display text-text-primary text-lg font-bold">
                      {sub.tiffin_plans?.name ?? tierLabel}
                    </h2>
                    <p className="text-text-secondary text-sm">
                      {sub.kitchens?.display_name ?? "Home kitchen"} ·{" "}
                      <span className="capitalize">{sub.tiffin_plans?.meal_slot ?? "lunch"}</span>
                    </p>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="border-border-subtle bg-surface-muted grid grid-cols-2 gap-3 rounded-[var(--radius-md)] border p-3 text-xs">
                    <div>
                      <p className="text-text-secondary">Meal credits</p>
                      <p className="text-text-primary mt-0.5 font-semibold">
                        {sub.remaining_credits} / {sub.total_credits} remaining
                      </p>
                    </div>
                    <div>
                      <p className="text-text-secondary">Start date</p>
                      <p className="text-text-primary mt-0.5 font-semibold">
                        {formatIstServiceDate(sub.start_date)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-text-primary text-base font-bold">
                      {formatInrFromPaise(sub.total_paise)}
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
    </AuthenticatedMarketplaceShell>
  );
}
