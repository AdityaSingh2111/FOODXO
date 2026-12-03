// src/lib/cart/local-cart-backup.ts
// Pure localStorage cart mirror preserving bags across Google OAuth redirects without circular imports.
"use client";

import { parseStoredScheduleCart } from "@/lib/cart/session-cart-parser";

import type { StoredScheduleCart } from "@/lib/cart/session-cart-parser";

export const LOCAL_CART_BACKUP_KEY = "homefood.cart.oauth_backup";
const BACKUP_TTL_MS = 12 * 60 * 60 * 1000;

interface StoredCartBackupPayload {
  readonly scheduleId: string;
  readonly savedAt: number;
  readonly raw: string;
}

/** Saves an authenticated/guest schedule cart backup into `localStorage` so OAuth redirects never drop items. */
export function saveLocalCartBackup(scheduleId: string, serializedCartJson: string): void {
  if (typeof window === "undefined") return;
  try {
    const record: StoredCartBackupPayload = {
      scheduleId,
      savedAt: Date.now(),
      raw: serializedCartJson,
    };
    window.localStorage.setItem(LOCAL_CART_BACKUP_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors in restricted browsing modes.
  }
}

/** Clears the localStorage OAuth cart backup. */
export function clearLocalCartBackup(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LOCAL_CART_BACKUP_KEY);
  } catch {
    // Ignore storage access errors cleanly.
  }
}

/** Reads a non-expired (<12h) localStorage cart backup if valid, or returns `null`. */
export function readFreshLocalCartBackup(): {
  readonly scheduleId: string;
  readonly raw: string;
  readonly parsed: StoredScheduleCart;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const rawBackup = window.localStorage.getItem(LOCAL_CART_BACKUP_KEY);
    if (!rawBackup) return null;
    const envelope = JSON.parse(rawBackup) as Partial<StoredCartBackupPayload>;
    if (
      typeof envelope.scheduleId !== "string" ||
      typeof envelope.raw !== "string" ||
      typeof envelope.savedAt !== "number"
    ) {
      return null;
    }
    if (Date.now() - envelope.savedAt > BACKUP_TTL_MS) {
      window.localStorage.removeItem(LOCAL_CART_BACKUP_KEY);
      return null;
    }
    const parsed = parseStoredScheduleCart(envelope.raw, envelope.scheduleId);
    if (!parsed) return null;
    return { scheduleId: envelope.scheduleId, raw: envelope.raw, parsed };
  } catch {
    return null;
  }
}
