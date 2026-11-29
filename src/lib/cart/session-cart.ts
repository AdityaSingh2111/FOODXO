// src/lib/cart/session-cart.ts
// Client-safe sessionStorage cart persistence and cached useSyncExternalStore subscription helpers.
"use client";

import { useSyncExternalStore } from "react";

import { routes } from "@/config/routes";

export const SESSION_CART_KEY_PREFIX = "homefood.cart.";
export const SESSION_CART_CHANGE_EVENT = "homefood:cart-change";

export interface StoredScheduleCart {
  readonly kitchenId: string;
  readonly scheduleId: string;
  readonly quantities: Record<string, number>;
}

export interface SessionCartSummary {
  readonly itemCount: number;
  readonly kitchenId: string | null;
  readonly scheduleId: string | null;
  readonly checkoutHref: string | null;
}

const EMPTY_CART_SUMMARY: SessionCartSummary = Object.freeze({
  itemCount: 0,
  kitchenId: null,
  scheduleId: null,
  checkoutHref: null,
});

let cachedRawSignature = "";
let cachedSummary: SessionCartSummary = EMPTY_CART_SUMMARY;

/**
 * Serializes item quantities into the compact `itemId:qty,...` URL checkout format.
 */
export function encodeCartItemsQuery(quantities: Record<string, number>): string {
  return Object.entries(quantities)
    .filter(([, qty]) => Number.isInteger(qty) && qty > 0)
    .map(([itemId, qty]) => `${itemId}:${String(qty)}`)
    .join(",");
}

/**
 * Builds the canonical checkout handoff URL for a kitchen, schedule, and item quantity map.
 */
export function buildCheckoutHref(
  kitchenId: string,
  scheduleId: string,
  quantities: Record<string, number>
): string {
  const encodedItems = encodeCartItemsQuery(quantities);
  if (!encodedItems) {
    return routes.customer.checkout;
  }
  return `${routes.customer.checkout}?kitchenId=${encodeURIComponent(kitchenId)}&scheduleId=${encodeURIComponent(scheduleId)}&items=${encodeURIComponent(encodedItems)}`;
}

function dispatchCartChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SESSION_CART_CHANGE_EVENT));
  }
}

/**
 * Persists active schedule quantities cleanly and notifies subscribed header badges.
 * Clears stale keys from prior meal schedules to enforce single-slot cart integrity.
 */
export function syncSessionCart(
  kitchenId: string,
  scheduleId: string,
  quantities: Record<string, number>
): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    const targetKey = `${SESSION_CART_KEY_PREFIX}${scheduleId}`;
    const keysToRemove: string[] = [];
    for (let idx = 0; idx < window.sessionStorage.length; idx += 1) {
      const key = window.sessionStorage.key(idx);
      if (key && key.startsWith(SESSION_CART_KEY_PREFIX) && key !== targetKey) {
        keysToRemove.push(key);
      }
    }
    for (const staleKey of keysToRemove) {
      window.sessionStorage.removeItem(staleKey);
    }

    const hasAny = Object.values(quantities).some((qty) => qty > 0);
    if (!hasAny) {
      window.sessionStorage.removeItem(targetKey);
    } else {
      window.sessionStorage.setItem(targetKey, JSON.stringify({ kitchenId, quantities }));
    }
  } catch {
    // sessionStorage may be blocked in strict private browsing; URL handoff continues cleanly.
  }

  dispatchCartChange();
}

function parseQuantitiesMap(raw: unknown): Record<string, number> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {};
  }
  const normalized: Record<string, number> = {};
  for (const [entryKey, entryVal] of Object.entries(raw)) {
    if (typeof entryVal === "number" && Number.isInteger(entryVal) && entryVal > 0) {
      normalized[entryKey] = entryVal;
    }
  }
  return normalized;
}

function readCachedCartSnapshot(): SessionCartSummary {
  if (typeof window === "undefined") {
    return EMPTY_CART_SUMMARY;
  }

  try {
    const parts: string[] = [];
    let bestScheduleId: string | null = null;
    let bestKitchenId: string | null = null;
    let bestQuantities: Record<string, number> | null = null;

    for (let idx = 0; idx < window.sessionStorage.length; idx += 1) {
      const key = window.sessionStorage.key(idx);
      if (!key || !key.startsWith(SESSION_CART_KEY_PREFIX)) continue;
      const rawValue = window.sessionStorage.getItem(key);
      if (!rawValue) continue;
      parts.push(`${key}=${rawValue}`);
      const scheduleId = key.slice(SESSION_CART_KEY_PREFIX.length);
      const parsed: unknown = JSON.parse(rawValue);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "kitchenId" in parsed &&
        typeof parsed.kitchenId === "string" &&
        "quantities" in parsed
      ) {
        bestScheduleId = scheduleId;
        bestKitchenId = parsed.kitchenId;
        bestQuantities = parseQuantitiesMap(parsed.quantities);
      }
    }

    const signature = parts.sort().join("|");
    if (signature === cachedRawSignature) {
      return cachedSummary;
    }

    cachedRawSignature = signature;
    if (!bestKitchenId || !bestScheduleId || !bestQuantities) {
      cachedSummary = EMPTY_CART_SUMMARY;
      return cachedSummary;
    }

    const itemCount = Object.values(bestQuantities).reduce((sum, qty) => sum + qty, 0);

    cachedSummary =
      itemCount > 0
        ? Object.freeze({
            itemCount,
            kitchenId: bestKitchenId,
            scheduleId: bestScheduleId,
            checkoutHref: buildCheckoutHref(bestKitchenId, bestScheduleId, bestQuantities),
          })
        : EMPTY_CART_SUMMARY;
    return cachedSummary;
  } catch {
    return EMPTY_CART_SUMMARY;
  }
}

function subscribeSessionCart(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener(SESSION_CART_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(SESSION_CART_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

/**
 * React 19 hydration-safe hook exposing active session cart count and checkout link.
 */
export function useSessionCartSummary(): SessionCartSummary {
  return useSyncExternalStore(
    subscribeSessionCart,
    readCachedCartSnapshot,
    () => EMPTY_CART_SUMMARY
  );
}

const MOBILE_LG_MEDIA_QUERY = "(max-width: 1023px)";

function subscribeBelowLg(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mediaQuery = window.matchMedia(MOBILE_LG_MEDIA_QUERY);
  mediaQuery.addEventListener("change", callback);
  return () => mediaQuery.removeEventListener("change", callback);
}

function getBelowLgSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(MOBILE_LG_MEDIA_QUERY).matches;
}

/**
 * Tracks `< 1024px` viewport breakpoints cleanly without SSR hydration mismatches.
 */
export function useIsBelowLgViewport(): boolean {
  return useSyncExternalStore(subscribeBelowLg, getBelowLgSnapshot, () => false);
}

export { consumeReorderIntent, saveReorderIntent } from "@/lib/cart/reorder-intent";
export type { ReorderIntent, ReorderIntentItem } from "@/lib/cart/reorder-intent";
