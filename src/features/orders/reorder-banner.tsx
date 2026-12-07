// src/features/orders/reorder-banner.tsx
// Compact signed-in homepage 1-tap Reorder Banner surfacing the customer's latest delivered meal.
import { Utensils } from "lucide-react";

import { Card } from "@/components/ui/card";
import { ReorderButton } from "@/features/orders/reorder-button";

import type { LatestReorderBannerOrder } from "@/lib/domain/growth.types";

export interface ReorderBannerProps {
  readonly latestOrder: LatestReorderBannerOrder;
}

/** Displays a crisp non-intrusive 1-tap reorder card above homepage discovery when signed in. */
export function ReorderBanner({ latestOrder }: ReorderBannerProps) {
  return (
    <Card
      data-testid="homepage-reorder-banner"
      className="border-primary/25 bg-primary-subtle/40 flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="bg-primary/10 text-primary inline-flex size-10 shrink-0 items-center justify-center rounded-full">
          <Utensils aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <p className="text-text-secondary text-xs font-semibold tracking-wide uppercase">
            Order Again · {latestOrder.orderNumber}
          </p>
          <p className="text-text-primary truncate text-sm font-bold sm:text-base">
            {latestOrder.kitchenName}
          </p>
          <p className="text-text-secondary truncate text-xs">{latestOrder.itemSummary}</p>
        </div>
      </div>

      <ReorderButton
        orderId={latestOrder.orderId}
        kitchenSlug={latestOrder.kitchenSlug}
        items={latestOrder.items}
        className="w-full shrink-0 sm:w-auto"
      />
    </Card>
  );
}
