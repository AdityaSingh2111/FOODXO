// src/features/discovery/schedule-cart-state.ts
// Cart quantity stepping, active session-cart resolution, and Order bag panel prop builders.
import { formatScheduleLabel } from "@/features/discovery/schedule-cart-helpers";

import type {
  LiveBagItemEntry,
  LiveOrderBagPanelProps,
} from "@/features/discovery/live-order-bag-panel";
import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { ScheduleSlotSummary } from "@/features/discovery/schedule-slot-section";
import type { SessionCartSummary } from "@/lib/cart/session-cart";

/**
 * Resolves the active schedule ID and item quantity map from synced sessionStorage cart state.
 */
export function resolveActiveKitchenCartState(
  sessionCart: SessionCartSummary,
  kitchenId: string,
  schedules: readonly ScheduleSlotSummary[],
  preferredScheduleId: string | null
): {
  readonly activeScheduleId: string | null;
  readonly selectedQuantities: Record<string, number>;
} {
  const hasSyncedKitchenCart =
    sessionCart.kitchenId === kitchenId &&
    sessionCart.itemCount > 0 &&
    schedules.some((entry) => entry.id === sessionCart.scheduleId);

  const selectedQuantities: Record<string, number> = {};
  if (hasSyncedKitchenCart) {
    for (const entry of sessionCart.items) {
      selectedQuantities[entry.menuScheduleItemId] = entry.quantity;
    }
  }

  return {
    activeScheduleId: hasSyncedKitchenCart ? sessionCart.scheduleId : preferredScheduleId,
    selectedQuantities,
  };
}

/**
 * Computes next cart quantity map when stepping an item by +1 or -1, resetting items if switching slots.
 */
export function computeNextCartQuantities(
  selectedQuantities: Readonly<Record<string, number>>,
  activeScheduleId: string | null,
  scheduleId: string,
  item: Pick<ScheduleMenuItemView, "menuScheduleItemId" | "remainingPortions" | "maxPerOrder">,
  delta: number
): {
  readonly nextQuantities: Record<string, number>;
  readonly switchedSlot: boolean;
} {
  const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
  const switching = activeScheduleId !== null && activeScheduleId !== scheduleId;
  const base = switching ? {} : selectedQuantities;
  const currentQty = base[item.menuScheduleItemId] ?? 0;
  const nextQty = Math.min(cap, Math.max(0, currentQty + delta));
  const nextQuantities = { ...base };

  if (nextQty === 0) {
    delete nextQuantities[item.menuScheduleItemId];
  } else {
    nextQuantities[item.menuScheduleItemId] = nextQty;
  }

  return {
    nextQuantities,
    switchedSlot:
      switching && delta > 0 && Object.values(selectedQuantities).some((qty) => qty > 0),
  };
}

/**
 * Aggregates active bag line entries, selected portion count, and integer food subtotal.
 */
export function summarizeActiveBag(
  activeSchedule: ScheduleSlotSummary | null,
  selectedQuantities: Readonly<Record<string, number>>
): {
  readonly entries: readonly LiveBagItemEntry[];
  readonly selectedCount: number;
  readonly subtotalPaise: number;
} {
  const entries: LiveBagItemEntry[] = [];
  let selectedCount = 0;
  let subtotalPaise = 0;

  for (const item of activeSchedule?.items ?? []) {
    const quantity = selectedQuantities[item.menuScheduleItemId] ?? 0;
    if (quantity > 0) {
      selectedCount += quantity;
      subtotalPaise += item.unitPricePaise * quantity;
      entries.push({ item, quantity });
    }
  }

  return { entries, selectedCount, subtotalPaise };
}

/**
 * Builds shared props passed to `LiveOrderBagPanel` and `ScheduleStickyBar`.
 */
export function buildBagPanelProps(params: {
  readonly kitchenId: string;
  readonly kitchenName: string;
  readonly activeSchedule: ScheduleSlotSummary | null;
  readonly selectedQuantities: Readonly<Record<string, number>>;
  readonly minOrderPaise: number;
  readonly freeDeliveryThresholdPaise: number;
  readonly slotDisabled: boolean;
  readonly checkoutHref: string;
  readonly onAdjustQuantity: (item: ScheduleMenuItemView, delta: number) => void;
}): LiveOrderBagPanelProps {
  const { entries, selectedCount, subtotalPaise } = summarizeActiveBag(
    params.activeSchedule,
    params.selectedQuantities
  );
  return {
    kitchenName: params.kitchenName,
    activeScheduleLabel: params.activeSchedule ? formatScheduleLabel(params.activeSchedule) : null,
    entries,
    selectedCount,
    subtotalPaise,
    minOrderPaise: params.minOrderPaise,
    freeDeliveryThresholdPaise: params.freeDeliveryThresholdPaise,
    slotDisabled: params.slotDisabled,
    canProceed: !params.slotDisabled && selectedCount > 0 && subtotalPaise >= params.minOrderPaise,
    checkoutHref: params.checkoutHref,
    onAdjustQuantity: params.onAdjustQuantity,
  };
}
