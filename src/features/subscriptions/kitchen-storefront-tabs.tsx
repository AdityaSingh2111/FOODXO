// src/features/subscriptions/kitchen-storefront-tabs.tsx
// Kitchen storefront tab switcher pairing daily Single Meals ordering with recurring Tiffin Plans.
"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";

import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { useOptionalDiscoveryPersonalization } from "@/features/discovery/discovery-personalization-context";
import { ScheduleCartBuilder } from "@/features/discovery/schedule-cart-builder";
import { useVegMode } from "@/lib/preferences/veg-mode";
import { formatInrFromPaise } from "@/lib/utils/money";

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

  const lowestTiffinPerMealPaise =
    tiffinPlans.length > 0
      ? Math.min(...tiffinPlans.map((p) => Math.round(p.pricePaise / Math.max(1, p.mealCredits))))
      : null;

  return (
    <Tabs
      value={activeTab}
      onValueChange={(next) =>
        setActiveTab(next === "tiffin-plans" ? "tiffin-plans" : "single-meals")
      }
      className="space-y-2 sm:space-y-4"
    >
      {tiffinPlans.length > 0 && lowestTiffinPerMealPaise !== null ? (
        <section
          aria-label="Daily Tiffin Plans summary"
          data-testid="kitchen-tiffin-summary-strip"
          className="border-border-subtle bg-surface-muted/60 space-y-1.5 rounded-[var(--card-radius)] border px-3 py-2 sm:px-4 sm:py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-text-primary inline-flex items-center gap-1.5 text-xs font-bold sm:text-sm">
                <CalendarDays aria-hidden="true" className="text-primary size-3.5 shrink-0" />
                <span>Daily Tiffin Plans</span>
              </h2>
              <span className="bg-primary-subtle text-primary tabular-nums-currency rounded-[var(--badge-radius)] px-2 py-0.5 text-xs font-semibold">
                {`From ${formatInrFromPaise(lowestTiffinPerMealPaise)}/meal`}
              </span>
            </div>

            {activeTab !== "tiffin-plans" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveTab("tiffin-plans")}
                className="min-h-[var(--control-hit-size)] shrink-0 text-xs font-semibold"
              >
                View Tiffins ({tiffinPlans.length})
              </Button>
            ) : null}
          </div>

          <ul className="text-text-secondary flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {tiffinPlans.map((plan) => {
              const perMealPaise = Math.round(plan.pricePaise / Math.max(1, plan.mealCredits));
              return (
                <li key={plan.id} className="tabular-nums-currency">
                  <strong className="text-text-primary font-semibold">{plan.name}</strong>
                  <span>
                    {" "}
                    · {formatInrFromPaise(plan.pricePaise)} ({formatInrFromPaise(perMealPaise)}/meal
                    · {plan.mealCredits} meals)
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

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

      <TabsContent value="tiffin-plans" forceMount>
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
