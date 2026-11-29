// src/features/subscriptions/kitchen-tiffin-plans.tsx
// Storefront tiffin subscription tier cards (Trial / Weekly / Monthly) with Mon-Sat rotating menu viewer.
"use client";

import { CalendarDays, Clock } from "lucide-react";
import { useState } from "react";

import { DietaryMark } from "@/components/patterns";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  EmptyState,
} from "@/components/ui";
import { formatInrFromPaise } from "@/lib/utils/money";

import { SubscribePlanModal } from "./subscribe-plan-modal";
import { PLAN_TIER_LABELS, WEEKDAY_MENU_ITEMS } from "./types";

import type { CustomerAddressOption, TiffinPlanCardItem } from "./types";

export interface KitchenTiffinPlansProps {
  readonly kitchenName: string;
  readonly kitchenSlug: string;
  readonly plans: readonly TiffinPlanCardItem[];
  readonly addresses: readonly CustomerAddressOption[];
  readonly isAuthenticated: boolean;
  readonly defaultStartDate: string;
  readonly maxStartDate: string;
}

/** Displays Trial, Weekly, and Monthly tiffin subscription plans with Mon-Sat dishes and subscribe CTA. */
export function KitchenTiffinPlans({
  kitchenName,
  kitchenSlug,
  plans,
  addresses,
  isAuthenticated,
  defaultStartDate,
  maxStartDate,
}: KitchenTiffinPlansProps) {
  const [selectedPlan, setSelectedPlan] = useState<TiffinPlanCardItem | null>(null);

  if (plans.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDays className="size-5" />}
        title="No tiffin subscription plans yet"
        description="This kitchen currently accepts single-meal orders. Switch to the Single Meals tab to order."
      />
    );
  }

  return (
    <section aria-labelledby="kitchen-tiffin-plans-heading" className="space-y-4">
      <div className="space-y-1">
        <h2
          id="kitchen-tiffin-plans-heading"
          className="font-display text-text-primary text-lg font-bold sm:text-xl"
        >
          Mon–Sat Homestyle Tiffin Plans
        </h2>
        <p className="text-text-secondary text-sm">
          Subscribe once via UPI QR. Skip any scheduled meal before cut-off for automatic next
          working-day rollover.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {plans.map((plan) => {
          const perMealPaise = Math.round(plan.pricePaise / plan.mealCredits);
          return (
            <Card key={plan.id} className="flex flex-col justify-between">
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="accent">{PLAN_TIER_LABELS[plan.planType]}</Badge>
                  <div className="flex items-center gap-2">
                    <DietaryMark dietaryType={plan.dietaryType} size="sm" />
                    <Badge variant="neutral" className="capitalize">
                      {plan.mealSlot}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-1">
                  <h3 className="font-display text-text-primary text-base font-bold sm:text-lg">
                    {plan.name}
                  </h3>
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-text-primary text-2xl font-bold">
                      {formatInrFromPaise(plan.pricePaise)}
                    </span>
                    <span className="text-text-secondary text-xs">
                      ({formatInrFromPaise(perMealPaise)} / meal · {plan.mealCredits} meals)
                    </span>
                  </div>
                </div>

                <p className="text-text-secondary flex items-center gap-1.5 text-xs">
                  <Clock aria-hidden="true" className="size-3.5 shrink-0" />
                  <span>Skip before {plan.cutoffTimeIst.slice(0, 5)} IST · Mon–Sat schedule</span>
                </p>
              </CardHeader>

              <CardContent className="pt-0">
                <div className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border p-3">
                  <p className="text-text-secondary mb-2 text-[11px] font-semibold tracking-wide uppercase">
                    Mon–Sat Rotating Menu
                  </p>
                  <dl className="space-y-1.5 text-xs">
                    {WEEKDAY_MENU_ITEMS.map(({ key, shortLabel }) => (
                      <div key={key} className="grid grid-cols-[2.5rem_1fr] gap-2">
                        <dt className="text-text-primary font-semibold">{shortLabel}</dt>
                        <dd className="text-text-secondary leading-snug">{plan.weeklyMenu[key]}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </CardContent>

              <CardFooter className="pt-0">
                <Button
                  type="button"
                  size="md"
                  className="w-full"
                  onClick={() => setSelectedPlan(plan)}
                >
                  Subscribe — {formatInrFromPaise(plan.pricePaise)}
                </Button>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <SubscribePlanModal
        plan={selectedPlan}
        kitchenName={kitchenName}
        kitchenSlug={kitchenSlug}
        addresses={addresses}
        isAuthenticated={isAuthenticated}
        defaultStartDate={defaultStartDate}
        maxStartDate={maxStartDate}
        onClose={() => setSelectedPlan(null)}
      />
    </section>
  );
}
