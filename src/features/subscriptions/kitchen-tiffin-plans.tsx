// src/features/subscriptions/kitchen-tiffin-plans.tsx
// Storefront tiffin subscription tier cards (Breakfast/Lunch/Dinner) with Mon-Sun rotating menu viewer.
"use client";

import { CalendarDays } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { Button, EmptyState } from "@/components/ui";
import { useOptionalDiscoveryPersonalization } from "@/features/discovery/discovery-personalization-context";

import { TiffinPlanCard } from "./tiffin-plan-card";
import { TIFFIN_POLICY_SUMMARY } from "./types";

const SubscribePlanModal = dynamic(
  () => import("./subscribe-plan-modal").then((mod) => mod.SubscribePlanModal),
  { ssr: false, loading: () => null }
);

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
export function KitchenTiffinPlans(props: KitchenTiffinPlansProps) {
  const {
    kitchenName,
    kitchenSlug,
    plans,
    addresses,
    kitchenLocalityId,
    isAuthenticated,
    defaultStartDate,
    maxStartDate,
  } = props;
  const personalization = useOptionalDiscoveryPersonalization();
  const effectiveAddresses =
    addresses.length > 0 ? addresses : (personalization?.customerAddresses ?? addresses);
  const effectiveIsAuthenticated = isAuthenticated || Boolean(personalization?.isAuthenticated);
  const [selectedPlan, setSelectedPlan] = useState<TiffinPlanCardItem | null>(null);
  const [slotFilter, setSlotFilter] = useState<"all" | TiffinMealSlot>("all");

  if (plans.length === 0) {
    return (
      <section aria-label="Daily tiffin plans">
        <h2 className="sr-only">Daily tiffin plans</h2>
        <EmptyState
          icon={<CalendarDays className="size-5" />}
          title="No tiffin subscription plans yet"
          description="This kitchen currently accepts single-meal orders. Switch to the Single Meals tab to order."
        />
      </section>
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
        {visiblePlans.map((plan) => (
          <TiffinPlanCard
            key={plan.id}
            plan={plan}
            defaultStartDate={defaultStartDate}
            onSubscribe={setSelectedPlan}
          />
        ))}
      </div>

      {selectedPlan ? (
        <SubscribePlanModal
          plan={selectedPlan}
          kitchenName={kitchenName}
          kitchenSlug={kitchenSlug}
          addresses={effectiveAddresses}
          kitchenLocalityId={kitchenLocalityId}
          isAuthenticated={effectiveIsAuthenticated}
          defaultStartDate={defaultStartDate}
          maxStartDate={maxStartDate}
          onClose={() => setSelectedPlan(null)}
        />
      ) : null}
    </section>
  );
}
