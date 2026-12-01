// src/features/discovery/schedule-sticky-bar.tsx
// High-contrast floating mobile bottom action bar with integrated slide-up BottomSheet order bag drawer.
"use client";

import { ArrowRight, ChevronUp, ShoppingBag } from "lucide-react";
import Link from "next/link";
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
import { cn } from "@/lib/utils/cn";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { LiveOrderBagPanelProps } from "@/features/discovery/live-order-bag-panel";

export type ScheduleStickyBarProps = Omit<LiveOrderBagPanelProps, "showHeader">;

/**
 * Floating terracotta mobile cart bar with `.cart-badge-bump` micro-animation that opens a
 * slide-up `BottomSheet` drawer containing the live order bag summary and checkout CTA.
 */
export function ScheduleStickyBar(props: ScheduleStickyBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const {
    kitchenName,
    selectedCount,
    subtotalPaise,
    minOrderPaise,
    freeDeliveryThresholdPaise,
    canProceed,
    checkoutHref,
  } = props;
  const [prevCount, setPrevCount] = useState(selectedCount);
  const [bumpKey, setBumpKey] = useState(0);

  if (selectedCount !== prevCount) {
    setPrevCount(selectedCount);
    if (selectedCount > prevCount) {
      setBumpKey((prev) => prev + 1);
    }
  }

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
        className="bg-primary text-primary-fg fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[var(--z-sticky)] flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 shadow-lg lg:hidden"
      >
        <div key={bumpKey} className={cn("min-w-0 space-y-0.5", bumpKey > 0 && "cart-badge-bump")}>
          <p className="text-sm font-semibold">
            {selectedCount === 1 ? "1 item" : `${selectedCount} items`} ·{" "}
            <span className="tabular-nums-currency font-bold">
              {formatInrFromPaise(subtotalPaise)}
            </span>
          </p>
          <p className="truncate text-xs opacity-90">{helperCopy}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={() => setDrawerOpen(true)}
            className="text-primary-fg hover:bg-primary-hover px-2.5 text-xs font-semibold"
          >
            <ShoppingBag aria-hidden="true" className="size-3.5" />
            <span>View Bag</span>
            <ChevronUp aria-hidden="true" className="size-3.5" />
          </Button>
          {canProceed ? (
            <Button
              asChild
              variant="secondary"
              size="md"
              className="bg-surface text-primary hover:bg-primary-subtle border-transparent px-3 font-bold"
            >
              <Link href={checkoutHref}>
                <span>Checkout</span>
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
        </div>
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
