// src/lib/cart/session-cart.ts
// Client-safe sessionStorage cart persistence and cached useSyncExternalStore subscription helpers.
"use client";

import { useSyncExternalStore } from "react";

import {
  clearLocalCartBackup,
  readFreshLocalCartBackup,
  saveLocalCartBackup,
} from "@/lib/cart/local-cart-backup";
import {
  EMPTY_CART_SUMMARY,
  buildCheckoutHref,
  buildSummaryFromStoredCart,
  encodeCartItemsQuery,
  parseQuantitiesMap,
  parseStoredScheduleCart,
} from "@/lib/cart/session-cart-parser";

import type {
  SessionCartItem,
  SessionCartItemMetadata,
  SessionCartMetadata,
  SessionCartSummary,
  StoredScheduleCart,
} from "@/lib/cart/session-cart-parser";

export { buildCheckoutHref, encodeCartItemsQuery };
export type {
  SessionCartItem,
  SessionCartItemMetadata,
  SessionCartMetadata,
  SessionCartSummary,
  StoredScheduleCart,
};
export { useIsBelowLgViewport, useIsBelowMdViewport } from "@/lib/utils/viewport";
export { consumeReorderIntent, saveReorderIntent } from "@/lib/cart/reorder-intent";
export type { ReorderIntent, ReorderIntentItem } from "@/lib/cart/reorder-intent";

export const SESSION_CART_KEY_PREFIX = "homefood.cart.";
export const SESSION_CART_CHANGE_EVENT = "homefood:cart-change";

let cachedRawSignature = "";
let cachedSummary: SessionCartSummary = EMPTY_CART_SUMMARY;

function dispatchCartChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SESSION_CART_CHANGE_EVENT));
  }
}

function readExistingStoredCart(): StoredScheduleCart | null {
  if (typeof window === "undefined") return null;
  try {
    for (let idx = 0; idx < window.sessionStorage.length; idx += 1) {
      const key = window.sessionStorage.key(idx);
      if (!key?.startsWith(SESSION_CART_KEY_PREFIX)) continue;
      const rawValue = window.sessionStorage.getItem(key);
      if (!rawValue) continue;
      const parsed = parseStoredScheduleCart(rawValue, key.slice(SESSION_CART_KEY_PREFIX.length));
      if (parsed) return parsed;
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return null;
}

/** Persists active schedule quantities cleanly and mirrors to localStorage OAuth backup. */
export function syncSessionCart(
  kitchenId: string,
  scheduleId: string,
  quantities: Record<string, number>,
  metadata?: SessionCartMetadata
): void {
  if (typeof window === "undefined") return;
  try {
    const targetKey = `${SESSION_CART_KEY_PREFIX}${scheduleId}`;
    for (let idx = window.sessionStorage.length - 1; idx >= 0; idx -= 1) {
      const key = window.sessionStorage.key(idx);
      if (key?.startsWith(SESSION_CART_KEY_PREFIX) && key !== targetKey)
        window.sessionStorage.removeItem(key);
    }
    const normalizedQuantities = parseQuantitiesMap(quantities);
    if (Object.keys(normalizedQuantities).length === 0) {
      window.sessionStorage.removeItem(targetKey);
      clearLocalCartBackup();
    } else {
      const existingRaw = window.sessionStorage.getItem(targetKey);
      const existing = existingRaw ? parseStoredScheduleCart(existingRaw, scheduleId) : null;
      const preserved = existing && existing.kitchenId === kitchenId ? existing : null;
      const serialized = JSON.stringify({
        kitchenId,
        quantities: normalizedQuantities,
        ...(metadata?.kitchenName || preserved?.kitchenName
          ? { kitchenName: metadata?.kitchenName ?? preserved?.kitchenName }
          : {}),
        ...(metadata?.kitchenSlug || preserved?.kitchenSlug
          ? { kitchenSlug: metadata?.kitchenSlug ?? preserved?.kitchenSlug }
          : {}),
        ...(metadata?.scheduleLabel || preserved?.scheduleLabel
          ? { scheduleLabel: metadata?.scheduleLabel ?? preserved?.scheduleLabel }
          : {}),
        ...(metadata?.itemsById || preserved?.itemsById
          ? { itemsById: metadata?.itemsById ?? preserved?.itemsById }
          : {}),
      });
      window.sessionStorage.setItem(targetKey, serialized);
      saveLocalCartBackup(scheduleId, serialized);
    }
  } catch {
    // sessionStorage may be blocked in strict private browsing; URL handoff continues cleanly.
  }
  dispatchCartChange();
}

/**
 * Increments or decrements a single item inside the persisted session cart while clamping to `maxAllowed`.
 */
export function adjustSessionCartItemQuantity(menuScheduleItemId: string, delta: number): void {
  if (typeof window === "undefined" || delta === 0) {
    return;
  }
  const active = readExistingStoredCart();
  if (!active) return;

  const currentQty = active.quantities[menuScheduleItemId] ?? 0;
  const meta = active.itemsById?.[menuScheduleItemId];
  const rawNext = currentQty + delta;
  const nextQty = meta ? Math.min(meta.maxAllowed, Math.max(0, rawNext)) : Math.max(0, rawNext);
  if (nextQty === currentQty) return;

  const nextQuantities = { ...active.quantities };
  if (nextQty <= 0) {
    delete nextQuantities[menuScheduleItemId];
  } else {
    nextQuantities[menuScheduleItemId] = nextQty;
  }

  syncSessionCart(active.kitchenId, active.scheduleId, nextQuantities, {
    kitchenName: active.kitchenName,
    kitchenSlug: active.kitchenSlug,
    scheduleLabel: active.scheduleLabel,
    itemsById: active.itemsById,
  });
}

/**
 * Removes all persisted schedule cart entries from `sessionStorage` and notifies subscribers.
 */
export function clearSessionCart(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const keysToRemove: string[] = [];
    for (let idx = 0; idx < window.sessionStorage.length; idx += 1) {
      const key = window.sessionStorage.key(idx);
      if (key && key.startsWith(SESSION_CART_KEY_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.sessionStorage.removeItem(key);
    }
    clearLocalCartBackup();
  } catch {
    // Ignore storage access errors cleanly.
  }

  dispatchCartChange();
}

/**
 * Reads the current `SessionCartSummary` directly from `sessionStorage` with referential caching.
 */
export function readSessionCartSnapshot(): SessionCartSummary {
  if (typeof window === "undefined") {
    return EMPTY_CART_SUMMARY;
  }

  try {
    const parts: string[] = [];
    let bestStored: StoredScheduleCart | null = null;

    for (let idx = 0; idx < window.sessionStorage.length; idx += 1) {
      const key = window.sessionStorage.key(idx);
      if (!key || !key.startsWith(SESSION_CART_KEY_PREFIX)) continue;
      const rawValue = window.sessionStorage.getItem(key);
      if (!rawValue) continue;
      parts.push(`${key}=${rawValue}`);
      const parsed = parseStoredScheduleCart(rawValue, key.slice(SESSION_CART_KEY_PREFIX.length));
      if (parsed) {
        bestStored = parsed;
      }
    }

    if (!bestStored) {
      const backup = readFreshLocalCartBackup();
      if (backup) {
        const key = `${SESSION_CART_KEY_PREFIX}${backup.scheduleId}`;
        window.sessionStorage.setItem(key, backup.raw);
        parts.push(`${key}=${backup.raw}`);
        bestStored = backup.parsed;
      }
    }

    const signature = parts.sort().join("|");
    if (signature === cachedRawSignature) {
      return cachedSummary;
    }

    cachedRawSignature = signature;
    cachedSummary = bestStored ? buildSummaryFromStoredCart(bestStored) : EMPTY_CART_SUMMARY;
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

/** React 19 hydration-safe hook exposing active session cart items, subtotal, and checkout link. */
export function useSessionCartSummary(): SessionCartSummary {
  return useSyncExternalStore(
    subscribeSessionCart,
    readSessionCartSnapshot,
    () => EMPTY_CART_SUMMARY
  );
}
