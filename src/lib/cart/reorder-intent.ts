// src/lib/cart/reorder-intent.ts
// Client-safe sessionStorage reorder intent persistence and open meal-slot item matcher.
"use client";

import { isBeforeCutoff } from "@/lib/utils/time";

export const SESSION_REORDER_KEY_PREFIX = "homefood.reorder.";
const REORDER_INTENT_TTL_MS = 15 * 60_000;

export interface ReorderIntentItem {
  readonly menuItemId: string;
  readonly name: string;
  readonly quantity: number;
}

export interface ReorderIntent {
  readonly kitchenSlug: string;
  readonly items: readonly ReorderIntentItem[];
  readonly createdAt: number;
}

export interface ReorderCandidateItem {
  readonly menuScheduleItemId: string;
  readonly menuItemId?: string | undefined;
  readonly name: string;
  readonly remainingPortions: number;
  readonly maxPerOrder: number;
}

export interface ReorderCandidateSchedule {
  readonly id: string;
  readonly mealSlot: string;
  readonly orderCutoffAt: string;
  readonly items: readonly ReorderCandidateItem[];
}

export interface ReorderMatchResult {
  readonly scheduleId: string;
  readonly mealSlot: string;
  readonly quantities: Record<string, number>;
  readonly matchedDishCount: number;
  readonly hasPartialAvailability: boolean;
}

/**
 * Persists a short-lived reorder intent keyed by kitchen slug into `sessionStorage`.
 */
export function saveReorderIntent(intent: ReorderIntent): void {
  if (typeof window === "undefined" || !intent.kitchenSlug.trim()) {
    return;
  }
  try {
    window.sessionStorage.setItem(
      `${SESSION_REORDER_KEY_PREFIX}${intent.kitchenSlug}`,
      JSON.stringify(intent)
    );
  } catch {
    // Ignore storage quota or private-browsing exceptions cleanly.
  }
}

/**
 * Reads and consumes a pending reorder intent for `kitchenSlug`, returning `null` if absent or expired.
 */
export function consumeReorderIntent(kitchenSlug: string): ReorderIntent | null {
  if (typeof window === "undefined" || !kitchenSlug.trim()) {
    return null;
  }
  const key = `${SESSION_REORDER_KEY_PREFIX}${kitchenSlug}`;
  try {
    const raw = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    if (!raw) {
      return null;
    }
    const parsedRaw: unknown = JSON.parse(raw);
    if (typeof parsedRaw !== "object" || parsedRaw === null) {
      return null;
    }
    // Safe: checked non-null object before field type narrowing below.
    const parsed = parsedRaw as { kitchenSlug?: unknown; createdAt?: unknown; items?: unknown };
    if (
      parsed.kitchenSlug !== kitchenSlug ||
      typeof parsed.createdAt !== "number" ||
      Date.now() - parsed.createdAt > REORDER_INTENT_TTL_MS ||
      !Array.isArray(parsed.items)
    ) {
      return null;
    }

    const normalizedItems: ReorderIntentItem[] = [];
    for (const entry of parsed.items) {
      if (typeof entry !== "object" || entry === null) {
        continue;
      }
      // Safe: narrowed non-null array entry before reading primitive fields.
      const itemRecord = entry as { menuItemId?: unknown; name?: unknown; quantity?: unknown };
      if (
        typeof itemRecord.menuItemId === "string" &&
        typeof itemRecord.name === "string" &&
        typeof itemRecord.quantity === "number" &&
        Number.isInteger(itemRecord.quantity) &&
        itemRecord.quantity > 0
      ) {
        normalizedItems.push({
          menuItemId: itemRecord.menuItemId,
          name: itemRecord.name,
          quantity: itemRecord.quantity,
        });
      }
    }

    if (normalizedItems.length === 0) {
      return null;
    }

    return {
      kitchenSlug: parsed.kitchenSlug,
      items: normalizedItems,
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

/**
 * Matches prior order items onto the best open schedule while clamping to live stock and caps.
 */
export function resolveReorderCartSelection(
  intent: ReorderIntent,
  schedules: readonly ReorderCandidateSchedule[],
  now: Date = new Date()
): ReorderMatchResult | null {
  const openSchedules = schedules.filter((schedule) =>
    isBeforeCutoff(now, new Date(schedule.orderCutoffAt))
  );

  let best: ReorderMatchResult | null = null;

  for (const schedule of openSchedules) {
    const quantities: Record<string, number> = {};
    let matchedDishCount = 0;
    let totalMatchedPortions = 0;
    let clampedOrMissing = false;

    for (const wanted of intent.items) {
      const normalizedWantedName = wanted.name.trim().toLowerCase();
      const matchedItem = schedule.items.find(
        (candidate) =>
          (candidate.menuItemId && candidate.menuItemId === wanted.menuItemId) ||
          candidate.name.trim().toLowerCase() === normalizedWantedName
      );

      if (!matchedItem) {
        clampedOrMissing = true;
        continue;
      }

      const cap = Math.max(0, Math.min(matchedItem.remainingPortions, matchedItem.maxPerOrder));
      const qty = Math.min(wanted.quantity, cap);
      if (qty <= 0) {
        clampedOrMissing = true;
        continue;
      }

      if (qty < wanted.quantity) {
        clampedOrMissing = true;
      }

      quantities[matchedItem.menuScheduleItemId] =
        (quantities[matchedItem.menuScheduleItemId] ?? 0) + qty;
      matchedDishCount += 1;
      totalMatchedPortions += qty;
    }

    if (matchedDishCount === 0) {
      continue;
    }

    const bestPortions = best
      ? Object.values(best.quantities).reduce((sum, count) => sum + count, 0)
      : 0;

    if (
      !best ||
      matchedDishCount > best.matchedDishCount ||
      (matchedDishCount === best.matchedDishCount && totalMatchedPortions > bestPortions)
    ) {
      best = {
        scheduleId: schedule.id,
        mealSlot: schedule.mealSlot,
        quantities,
        matchedDishCount,
        hasPartialAvailability: clampedOrMissing,
      };
    }
  }

  return best;
}
