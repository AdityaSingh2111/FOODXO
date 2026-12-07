// src/features/subscriptions/kitchen-storefront-tabs.tsx
// Kitchen storefront tab switcher pairing daily Single Meals ordering with recurring Tiffin Plans.
"use client";

import { useEffect, useState } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { useOptionalDiscoveryPersonalization } from "@/features/discovery/discovery-personalization-context";
import { ScheduleCartBuilder } from "@/features/discovery/schedule-cart-builder";
import { useVegMode } from "@/lib/preferences/veg-mode";

import { KitchenTiffinPlans } from "./kitchen-tiffin-plans";
import { KitchenWorkspaceTrustCard } from "./kitchen-workspace-trust-card";

import type { CustomerAddressOption, TiffinPlanCardItem } from "./types";
import type { KitchenScheduleView } from "@/features/discovery/schedule-cart-builder";

export interface KitchenStorefrontTabsProps {
  readonly kitchenId: string;
  readonly kitchenSlug: string;
  readonly kitchenName: string;
  readonly isAcceptingOrders: boolean;
  readonly isPureVegKitchen?: boolean | undefined;
  readonly globalVegMode?: boolean | undefined;
  readonly schedules: readonly KitchenScheduleView[];
  readonly minOrderPaise: number;
  readonly freeDeliveryThresholdPaise: number;
  readonly tiffinPlans: readonly TiffinPlanCardItem[];
  readonly addresses: readonly CustomerAddressOption[];
  readonly kitchenLocalityId?: string | undefined;
  readonly isAuthenticated: boolean;
  readonly defaultStartDate: string;
  readonly maxStartDate: string;
  /** Verified chef-uploaded Home Kitchen Workspace cover photo URL when published. */
  readonly kitchenPhotoUrl?: string | null | undefined;
  /** Admin-verified chef trust badge status. */
  readonly isVerifiedChef?: boolean | undefined;
  /** Deep-link to a specific tab from ?tab= query param. */
  readonly initialTab?: "single-meals" | "tiffin-plans" | undefined;
}

const UNDERLINE_TAB_TRIGGER_CLASS =
  "min-h-[var(--control-hit-size)] flex-none rounded-none border-b-2 border-transparent bg-transparent px-1 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary data-[state=active]:border-primary data-[state=active]:border-x-0 data-[state=active]:border-t-0 data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none";

/** Switches smoothly between daily portion booking and Mon-Sat tiffin subscription plans. */
export function KitchenStorefrontTabs({
  kitchenId,
  kitchenSlug,
  kitchenName,
  isAcceptingOrders,
  isPureVegKitchen = false,
  globalVegMode = false,
  schedules,
  minOrderPaise,
  freeDeliveryThresholdPaise,
  tiffinPlans,
  addresses,
  kitchenLocalityId,
  isAuthenticated,
  defaultStartDate,
  maxStartDate,
  kitchenPhotoUrl = null,
  isVerifiedChef = false,
  initialTab,
}: KitchenStorefrontTabsProps) {
  const [activeTab, setActiveTab] = useState<"single-meals" | "tiffin-plans">(
    initialTab ?? "single-meals"
  );
  const storeVegMode = useVegMode(globalVegMode);
  const effectiveVegMode = globalVegMode || storeVegMode;
  const personalization = useOptionalDiscoveryPersonalization();
  const effectiveAddresses = personalization?.hydrated
    ? personalization.customerAddresses
    : addresses;
  const effectiveAuthenticated = isAuthenticated || Boolean(personalization?.isAuthenticated);

  useEffect(() => {
    if (initialTab || typeof window === "undefined") {
      return;
    }
    const syncFromUrl = () => {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam === "plans") {
        setActiveTab("tiffin-plans");
      }
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [initialTab]);

  return (
    <Tabs
      value={activeTab}
      onValueChange={(next) =>
        setActiveTab(next === "tiffin-plans" ? "tiffin-plans" : "single-meals")
      }
      className="space-y-2 sm:space-y-4"
    >
      <TabsList className="border-border-subtle h-auto w-full justify-start gap-6 rounded-none border-0 border-b bg-transparent p-0">
        <TabsTrigger value="single-meals" className={UNDERLINE_TAB_TRIGGER_CLASS}>
          Single Meals
        </TabsTrigger>
        <TabsTrigger value="tiffin-plans" className={UNDERLINE_TAB_TRIGGER_CLASS}>
          Daily Tiffins{tiffinPlans.length > 0 ? ` (${tiffinPlans.length})` : ""}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="single-meals">
        <ScheduleCartBuilder
          kitchenId={kitchenId}
          kitchenSlug={kitchenSlug}
          kitchenName={kitchenName}
          isAcceptingOrders={isAcceptingOrders}
          isPureVegKitchen={isPureVegKitchen}
          globalVegMode={effectiveVegMode}
          schedules={schedules}
          minOrderPaise={minOrderPaise}
          freeDeliveryThresholdPaise={freeDeliveryThresholdPaise}
        />
      </TabsContent>

      <TabsContent value="tiffin-plans">
        <KitchenWorkspaceTrustCard
          kitchenName={kitchenName}
          kitchenPhotoUrl={kitchenPhotoUrl}
          isVerifiedChef={isVerifiedChef}
        />
        <KitchenTiffinPlans
          kitchenName={kitchenName}
          kitchenSlug={kitchenSlug}
          plans={tiffinPlans}
          addresses={effectiveAddresses}
          kitchenLocalityId={kitchenLocalityId}
          isAuthenticated={effectiveAuthenticated}
          defaultStartDate={defaultStartDate}
          maxStartDate={maxStartDate}
        />
      </TabsContent>
    </Tabs>
  );
}
