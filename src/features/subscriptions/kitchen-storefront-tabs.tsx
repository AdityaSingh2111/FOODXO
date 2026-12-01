// src/features/subscriptions/kitchen-storefront-tabs.tsx
// Kitchen storefront tab switcher pairing daily Single Meals ordering with recurring Tiffin Plans.
"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { ScheduleCartBuilder } from "@/features/discovery/schedule-cart-builder";

import { KitchenTiffinPlans } from "./kitchen-tiffin-plans";

import type { CustomerAddressOption, TiffinPlanCardItem } from "./types";
import type { KitchenScheduleView } from "@/features/discovery/schedule-cart-builder";

export interface KitchenStorefrontTabsProps {
  readonly kitchenId: string;
  readonly kitchenSlug: string;
  readonly kitchenName: string;
  readonly isAcceptingOrders: boolean;
  readonly schedules: readonly KitchenScheduleView[];
  readonly minOrderPaise: number;
  readonly freeDeliveryThresholdPaise: number;
  readonly tiffinPlans: readonly TiffinPlanCardItem[];
  readonly addresses: readonly CustomerAddressOption[];
  readonly isAuthenticated: boolean;
  readonly defaultStartDate: string;
  readonly maxStartDate: string;
  /** Deep-link to a specific tab from ?tab= query param. */
  readonly initialTab?: "single-meals" | "tiffin-plans" | undefined;
}

/** Switches smoothly between daily portion booking and Mon-Sat tiffin subscription plans. */
export function KitchenStorefrontTabs({
  kitchenId,
  kitchenSlug,
  kitchenName,
  isAcceptingOrders,
  schedules,
  minOrderPaise,
  freeDeliveryThresholdPaise,
  tiffinPlans,
  addresses,
  isAuthenticated,
  defaultStartDate,
  maxStartDate,
  initialTab,
}: KitchenStorefrontTabsProps) {
  return (
    <Tabs defaultValue={initialTab ?? "single-meals"} className="space-y-4">
      <TabsList className="w-full max-w-md justify-start">
        <TabsTrigger value="single-meals" className="min-h-[var(--control-hit-size)] flex-1">
          Single Meals
        </TabsTrigger>
        <TabsTrigger value="tiffin-plans" className="min-h-[var(--control-hit-size)] flex-1">
          Daily Tiffins{tiffinPlans.length > 0 ? ` (${tiffinPlans.length})` : ""}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="single-meals">
        <ScheduleCartBuilder
          kitchenId={kitchenId}
          kitchenSlug={kitchenSlug}
          kitchenName={kitchenName}
          isAcceptingOrders={isAcceptingOrders}
          schedules={schedules}
          minOrderPaise={minOrderPaise}
          freeDeliveryThresholdPaise={freeDeliveryThresholdPaise}
        />
      </TabsContent>

      <TabsContent value="tiffin-plans">
        <KitchenTiffinPlans
          kitchenName={kitchenName}
          kitchenSlug={kitchenSlug}
          plans={tiffinPlans}
          addresses={addresses}
          isAuthenticated={isAuthenticated}
          defaultStartDate={defaultStartDate}
          maxStartDate={maxStartDate}
        />
      </TabsContent>
    </Tabs>
  );
}
