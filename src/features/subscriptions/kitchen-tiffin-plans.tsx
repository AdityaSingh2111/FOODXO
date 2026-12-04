// src/features/subscriptions/kitchen-tiffin-plans.tsx
// Storefront tiffin subscription tier cards (Breakfast/Lunch/Dinner) with Mon-Sun rotating menu viewer.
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
import {
  TIFFIN_POLICY_SUMMARY,
  WEEKDAY_MENU_ITEMS,
  formatPlanCadenceLabel,
  getPlanTierLabel,
  getSlotCutoffPolicyText,
} from "./types";

import type { CustomerAddressOption, TiffinPlanCardItem } from "./types";
import type { TiffinMealSlot } from "@/lib/validation";

export interface KitchenTiffinPlansProps {
  readonly kitchenName: string;
  readonly kitchenSlug: string;
  readonly plans: readonly TiffinPlanCardItem[];
  readonly addresses: readonly CustomerAddressOption[];
  readonly kitchenLocalityId?: string | undefined;
  readonly isAuthenticated: boolean;
  readonly defaultStartDate: string;
  readonly maxStartDate: string;
}

const SLOT_FILTER_OPTIONS: ReadonlyArray<{
  readonly value: "all" | TiffinMealSlot;
  readonly label: string;
}> = [
  { value: "all", label: "All Slots" },
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
];

/** Displays Everyday/Mon-Sat tiffin subscription plans across Breakfast, Lunch, and Dinner slots. */
export function KitchenTiffinPlans({
  kitchenName,
  kitchenSlug,
  plans,
  addresses,
  kitchenLocalityId,
  isAuthenticated,
  defaultStartDate,
  maxStartDate,
}: KitchenTiffinPlansProps) {
  const [selectedPlan, setSelectedPlan] = useState<TiffinPlanCardItem | null>(null);
  const [slotFilter, setSlotFilter] = useState<"all" | TiffinMealSlot>("all");

  if (plans.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDays className="size-5" />}
        title="No tiffin subscription plans yet"
        description="This kitchen currently accepts single-meal orders. Switch to the Single Meals tab to order."
      />
    );
  }

  const availableSlots = new Set(plans.map((p) => p.mealSlot));
  const visiblePlans =
    slotFilter === "all" ? plans : plans.filter((p) => p.mealSlot === slotFilter);

  return (
    <section aria-labelledby="kitchen-tiffin-plans-heading" className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h2
            id="kitchen-tiffin-plans-heading"
            className="font-display text-text-primary text-lg font-bold sm:text-xl"
          >
            Everyday &amp; Weekly Tiffin Plans
          </h2>
          <p className="text-text-secondary text-sm">{TIFFIN_POLICY_SUMMARY}</p>
        </div>

        {availableSlots.size > 1 ? (
          <div
            role="group"
            aria-label="Filter tiffin plans by meal slot"
            className="flex flex-wrap gap-2"
          >
            {SLOT_FILTER_OPTIONS.filter(
              (opt) => opt.value === "all" || availableSlots.has(opt.value)
            ).map((opt) => (
              <Button
                key={opt.value}
                type="button"
                size="md"
                variant={slotFilter === opt.value ? "primary" : "outline"}
                aria-pressed={slotFilter === opt.value}
                onClick={() => setSlotFilter(opt.value)}
                className="rounded-[var(--badge-radius)]"
              >
                {opt.label}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {visiblePlans.map((plan) => {
          const serviceDays = plan.serviceDays ?? "everyday";
          const maxSkips = plan.maxSkips ?? 2;
          const perMealPaise = Math.round(plan.pricePaise / plan.mealCredits);
          const showSunday = serviceDays === "everyday" || Boolean(plan.weeklyMenu.sun);
          const menuRows = showSunday
            ? WEEKDAY_MENU_ITEMS
            : WEEKDAY_MENU_ITEMS.filter((item) => item.key !== "sun");

          const weekKeys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
          const parsedStart = new Date(`${defaultStartDate}T00:00:00Z`);
          const todayKey =
            weekKeys[((Number.isNaN(parsedStart.getTime()) ? 1 : parsedStart.getUTCDay()) + 6) % 7];
          const firstIdx = Math.max(
            0,
            menuRows.findIndex((item) => item.key === todayKey)
          );
          const previewRows = [
            { prefix: "Today", item: menuRows[firstIdx] },
            { prefix: "Next", item: menuRows[(firstIdx + 1) % menuRows.length] },
          ];

          return (
            <Card key={plan.id} className="flex flex-col justify-between">
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="accent">
                      {getPlanTierLabel(plan.planType, serviceDays, plan.mealCredits)}
                    </Badge>
                    <Badge variant="info">{formatPlanCadenceLabel(serviceDays)}</Badge>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <DietaryMark dietaryType={plan.dietaryType} size="sm" />
                    <span className="text-text-secondary text-xs font-medium capitalize">
                      {plan.mealSlot}
                    </span>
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
                  <span>
                    Skip by {getSlotCutoffPolicyText(plan.mealSlot, plan.cutoffTimeIst)} · Up to{" "}
                    {maxSkips} {maxSkips === 1 ? "skip rollover" : "skip rollovers"}
                  </span>
                </p>
              </CardHeader>

              <CardContent className="space-y-2.5 pt-0">
                <div className="bg-surface-muted space-y-1.5 rounded-[var(--radius-md)] p-3 text-xs">
                  {previewRows.map(({ prefix, item }) =>
                    item ? (
                      <div key={prefix} className="grid grid-cols-[5rem_1fr] gap-2">
                        <span className="text-text-primary font-semibold">
                          {prefix} ({item.shortLabel})
                        </span>
                        <span className="text-text-secondary leading-snug">
                          {plan.weeklyMenu[item.key] ?? "Chef's Sunday Special"}
                        </span>
                      </div>
                    ) : null
                  )}
                </div>

                <details className="border-border-subtle rounded-[var(--radius-md)] border px-3 py-2">
                  <summary className="text-brand-primary flex min-h-8 cursor-pointer items-center justify-between text-xs font-semibold">
                    {showSunday ? "See 7-day menu" : "See 6-day menu"}
                  </summary>
                  <dl className="border-border-subtle mt-2 space-y-1.5 border-t pt-2 text-xs">
                    {menuRows.map(({ key, shortLabel }) => (
                      <div key={key} className="grid grid-cols-[2.5rem_1fr] gap-2">
                        <dt className="text-text-primary font-semibold">{shortLabel}</dt>
                        <dd className="text-text-secondary leading-snug">
                          {plan.weeklyMenu[key] ?? "Chef's Sunday Special"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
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
        kitchenLocalityId={kitchenLocalityId}
        isAuthenticated={isAuthenticated}
        defaultStartDate={defaultStartDate}
        maxStartDate={maxStartDate}
        onClose={() => setSelectedPlan(null)}
      />
    </section>
  );
}
