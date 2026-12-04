// src/lib/cart/local-cart-sync.ts
// Client hook syncing sessionStorage/localStorage cart state with `/api/cart/draft` across sign-in & devices.
"use client";

import { useEffect, useRef } from "react";

import { routes } from "@/config/routes";
import {
  SESSION_CART_CHANGE_EVENT,
  readSessionCartSnapshot,
  syncSessionCart,
} from "@/lib/cart/session-cart";
import { scheduleIdleWork } from "@/lib/utils/idle-callback";
import { cartDraftItemSchema } from "@/lib/validation/growth.schema";

import type { SessionCartItemMetadata } from "@/lib/cart/session-cart-parser";
import type { DietaryType } from "@/lib/validation/catalog.schema";

interface ParsedDraftItem {
  readonly menuScheduleItemId: string;
  readonly name: string;
  readonly unitPricePaise: number;
  readonly dietaryType: DietaryType;
  readonly maxAllowed: number;
  readonly quantity: number;
  readonly scheduleId: string | null;
  readonly kitchenName: string | null;
  readonly kitchenSlug: string | null;
}

interface ServerCartDraftPayload {
  readonly draft?: {
    readonly kitchenId?: unknown;
    readonly items?: unknown;
  } | null;
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function parseDraftItem(raw: unknown): ParsedDraftItem | null {
  const parsed = cartDraftItemSchema.safeParse(raw);
  if (!parsed.success) return null;
  const item = parsed.data;
  return {
    menuScheduleItemId: item.menuScheduleItemId,
    name: item.name,
    unitPricePaise: item.unitPricePaise,
    dietaryType: item.dietaryType,
    maxAllowed: item.maxAllowed,
    quantity: item.quantity,
    scheduleId: item.scheduleId ?? null,
    kitchenName: item.kitchenName ?? null,
    kitchenSlug: item.kitchenSlug ?? null,
  };
}

function buildPutDraftPayload() {
  const summary = readSessionCartSnapshot();
  if (summary.itemCount === 0 || !summary.kitchenId || !summary.scheduleId) {
    return null;
  }
  return {
    kitchenId: summary.kitchenId,
    scheduleId: summary.scheduleId,
    kitchenName: summary.kitchenName ?? undefined,
    kitchenSlug: summary.kitchenSlug ?? undefined,
    items: summary.items.map((item) => ({
      menuScheduleItemId: item.menuScheduleItemId,
      name: item.name,
      unitPricePaise: item.unitPricePaise,
      dietaryType: item.dietaryType,
      maxAllowed: item.maxAllowed,
      quantity: item.quantity,
      scheduleId: summary.scheduleId,
      kitchenName: summary.kitchenName ?? undefined,
      kitchenSlug: summary.kitchenSlug ?? undefined,
    })),
  };
}

function hydrateSessionFromServerDraft(payload: ServerCartDraftPayload): void {
  const draft = payload.draft;
  if (
    !draft ||
    typeof draft.kitchenId !== "string" ||
    !isUnknownArray(draft.items) ||
    draft.items.length === 0
  ) {
    return;
  }
  const parsedItems = draft.items
    .map(parseDraftItem)
    .filter((entry): entry is ParsedDraftItem => entry !== null);
  const first = parsedItems[0];
  if (!first?.scheduleId) return;

  const quantities: Record<string, number> = {};
  const itemsById: Record<string, SessionCartItemMetadata> = {};
  for (const row of parsedItems) {
    quantities[row.menuScheduleItemId] = row.quantity;
    itemsById[row.menuScheduleItemId] = {
      name: row.name,
      unitPricePaise: row.unitPricePaise,
      dietaryType: row.dietaryType,
      maxAllowed: row.maxAllowed,
    };
  }
  if (Object.keys(quantities).length === 0) return;

  syncSessionCart(draft.kitchenId, first.scheduleId, quantities, {
    kitchenName: first.kitchenName ?? undefined,
    kitchenSlug: first.kitchenSlug ?? undefined,
    itemsById,
  });
}

/** Syncs signed-in users' bag with `/api/cart/draft` while preserving offline/OAuth guest carts. */
export function useOAuthCartDraftSync(isAuthenticated: boolean): void {
  const hydratedRef = useRef(false);

  useEffect(() => {
    if (
      !isAuthenticated ||
      typeof window === "undefined" ||
      typeof globalThis.fetch !== "function"
    ) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    let isApplyingRemoteDraft = false;
    const syncRemote = async () => {
      try {
        const body = buildPutDraftPayload();
        if (!body) {
          await globalThis.fetch(routes.api.cartDraft, { method: "DELETE" }).catch(() => undefined);
          return;
        }
        await globalThis
          .fetch(routes.api.cartDraft, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
          .catch(() => undefined);
      } catch {
        // Ignore network errors cleanly.
      }
    };

    if (!hydratedRef.current) {
      hydratedRef.current = true;
    }

    const cancelInitialSync = scheduleIdleWork(() => {
      const local = buildPutDraftPayload();
      if (local) {
        void syncRemote();
      } else {
        void Promise.resolve(globalThis.fetch(routes.api.cartDraft))
          .then(async (res) => {
            if (!res || !res.ok) return;
            const data = (await res.json()) as ServerCartDraftPayload;
            if (readSessionCartSnapshot().itemCount === 0) {
              try {
                isApplyingRemoteDraft = true;
                hydrateSessionFromServerDraft(data);
              } finally {
                isApplyingRemoteDraft = false;
              }
            }
          })
          .catch(() => undefined);
      }
    });

    const handleChange = () => {
      if (isApplyingRemoteDraft) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void syncRemote();
      }, 300);
    };

    window.addEventListener(SESSION_CART_CHANGE_EVENT, handleChange);
    return () => {
      cancelInitialSync();
      if (timer) clearTimeout(timer);
      window.removeEventListener(SESSION_CART_CHANGE_EVENT, handleChange);
    };
  }, [isAuthenticated]);
}
