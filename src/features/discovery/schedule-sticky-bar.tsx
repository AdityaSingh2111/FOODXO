// src/features/discovery/schedule-sticky-bar.tsx
// High-contrast floating mobile bottom action bar with integrated slide-up BottomSheet order bag drawer.
"use client";

import { ChevronUp, ShoppingBag } from "lucide-react";
import { useState } from "react";

import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
  Button,
} from "@/components/ui";
import { LiveOrderBagPanel } from "@/features/discovery/live-order-bag-panel";
import { useRegisterFloatingDock } from "@/lib/ui/floating-dock-store";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { LiveOrderBagPanelProps } from "@/features/discovery/live-order-bag-panel";

export type ScheduleStickyBarProps = Omit<LiveOrderBagPanelProps, "showHeader">;

/**
 * Floating high-contrast mobile action bar that opens a smooth slide-up `BottomSheet`
 * drawer containing the full live order bag summary and checkout CTA.
 */
export function ScheduleStickyBar(props: ScheduleStickyBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { kitchenName, selectedCount, subtotalPaise, minOrderPaise, freeDeliveryThresholdPaise } =
    props;

  useRegisterFloatingDock(selectedCount > 0);

  if (selectedCount <= 0) {
    return null;
  }

  const remainingForFreeDelivery =
    freeDeliveryThresholdPaise > 0 ? Math.max(0, freeDeliveryThresholdPaise - subtotalPaise) : 0;

  let helperCopy = "Tap to review bag & checkout";
  if (subtotalPaise < minOrderPaise) {
    helperCopy = `Minimum food order is ${formatInrFromPaise(minOrderPaise)}`;
  } else if (freeDeliveryThresholdPaise > 0 && remainingForFreeDelivery > 0) {
    helperCopy = `Add ${formatInrFromPaise(remainingForFreeDelivery)} more for free delivery`;
  } else if (freeDeliveryThresholdPaise > 0) {
    helperCopy = "Free delivery unlocked";
  }

  return (
    <>
      <div
        role="region"
        aria-label="Mobile order bag bar"
        className="bg-text-primary text-bg border-text-primary/15 fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[var(--z-sticky)] flex items-center justify-between gap-3 rounded-[var(--card-radius)] border px-4 py-3 shadow-lg lg:hidden"
      >
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-semibold">
            {selectedCount === 1 ? "1 item selected" : `${selectedCount} items selected`} ·{" "}
            <span className="tabular-nums-currency font-bold">
              {formatInrFromPaise(subtotalPaise)}
            </span>
          </p>
          <p className="truncate text-xs opacity-90">{helperCopy}</p>
        </div>

        <Button
          type="button"
          variant="primary"
          size="md"
          onClick={() => setDrawerOpen(true)}
          className="shrink-0"
        >
          <ShoppingBag aria-hidden="true" className="size-4" />
          <span>View bag</span>
          <ChevronUp aria-hidden="true" className="size-4" />
        </Button>
      </div>

      <BottomSheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <BottomSheetContent>
          <BottomSheetHeader>
            <BottomSheetTitle>{kitchenName} bag</BottomSheetTitle>
            <BottomSheetDescription>
              Review selected portions, free-delivery progress, and proceed to UPI checkout.
            </BottomSheetDescription>
          </BottomSheetHeader>
          <LiveOrderBagPanel {...props} showHeader={false} />
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
}
