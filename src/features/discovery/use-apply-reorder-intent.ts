// src/features/discovery/use-apply-reorder-intent.ts
// Client effect hook hydrating ScheduleCartBuilder once when ?reorder=1 and session intent exist.
"use client";

import { useEffect, useRef } from "react";

import { toast } from "@/components/ui";
import { consumeReorderIntent, resolveReorderCartSelection } from "@/lib/cart/reorder-intent";

import type { ReorderCandidateSchedule } from "@/lib/cart/reorder-intent";

export interface UseApplyReorderIntentOptions {
  /** Kitchen URL slug matching the saved sessionStorage reorder intent. */
  readonly kitchenSlug?: string | undefined;
  /** Whether the kitchen is currently accepting incoming orders. */
  readonly isAcceptingOrders: boolean;
  /** Published meal schedules displayed in the storefront builder. */
  readonly schedules: readonly ReorderCandidateSchedule[];
  /** Callback populating active slot and quantities inside `ScheduleCartBuilder`. */
  readonly onApplySelection: (scheduleId: string, quantities: Record<string, number>) => void;
}

/**
 * Applies a pending 1-tap reorder intent on mount when `?reorder=1` is present in the URL.
 */
export function useApplyReorderIntent({
  kitchenSlug,
  isAcceptingOrders,
  schedules,
  onApplySelection,
}: UseApplyReorderIntentOptions): void {
  const appliedRef = useRef(false);
  const onApplyRef = useRef(onApplySelection);

  useEffect(() => {
    onApplyRef.current = onApplySelection;
  }, [onApplySelection]);

  useEffect(() => {
    if (appliedRef.current || !kitchenSlug || typeof window === "undefined") {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("reorder") !== "1") {
      return;
    }

    appliedRef.current = true;
    const intent = consumeReorderIntent(kitchenSlug);
    if (!intent) {
      return;
    }

    if (!isAcceptingOrders) {
      toast.info("This kitchen is paused right now. Check back soon to reorder.");
      return;
    }

    const matched = resolveReorderCartSelection(intent, schedules, new Date());
    if (!matched) {
      toast.info("Those dishes aren't available in an open slot right now.");
      return;
    }

    onApplyRef.current(matched.scheduleId, matched.quantities);
    const dishLabel = matched.matchedDishCount === 1 ? "dish" : "dishes";
    if (matched.hasPartialAvailability) {
      toast.info(
        `Added ${matched.matchedDishCount} available ${dishLabel} from your previous order.`
      );
      return;
    }

    toast.success(`Added ${matched.matchedDishCount} ${dishLabel} from your previous order.`);
  }, [kitchenSlug, isAcceptingOrders, schedules]);
}
