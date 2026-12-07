// src/server/domains/orders/cart-drafts.service.ts
// Owner-scoped persistent cart draft read/save/clear helpers backing OAuth-safe bag sync.
import "server-only";

import { saveCartDraftSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  deleteCartDraftByUserIdRepo,
  getCartDraftByUserIdRepo,
  upsertCartDraftRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { Json } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface CartDraftSnapshot {
  readonly kitchenId: string | null;
  readonly mealSlot: string | null;
  readonly serviceDate: string | null;
  readonly items: readonly unknown[];
  readonly promoCode: string | null;
  readonly updatedAt: string;
}

/** Loads the authenticated user's persisted cart draft from `cart_drafts`, or `null`. */
export async function getCallerCartDraft(
  client?: TypedSupabaseClient
): Promise<CartDraftSnapshot | null> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const row = await getCartDraftByUserIdRepo(db, actor.userId);
  if (!row) return null;
  const items = Array.isArray(row.items) ? row.items : [];
  if (items.length === 0) return null;
  return {
    kitchenId: row.kitchen_id,
    mealSlot: row.meal_slot,
    serviceDate: row.service_date,
    items,
    promoCode: row.promo_code,
    updatedAt: row.updated_at,
  };
}

/** Saves or updates the caller's persistent OAuth-safe cart draft inside `cart_drafts`. */
export async function saveCallerCartDraft(
  input: unknown,
  client?: TypedSupabaseClient,
  verifiedActor?: { readonly userId: string }
): Promise<CartDraftSnapshot> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = verifiedActor ?? (await authorize({ client: db }));
  await enforceActionRateLimit(
    { key: `cart:draft:user:${actor.userId}`, limit: 60, windowSeconds: 60 },
    "Too many cart updates. Please wait a moment."
  );

  const parsed = saveCartDraftSchema.parse(input);
  if (parsed.items.length === 0 || !parsed.kitchenId) {
    await deleteCartDraftByUserIdRepo(db, actor.userId);
    return {
      kitchenId: null,
      mealSlot: null,
      serviceDate: null,
      items: [],
      promoCode: null,
      updatedAt: new Date().toISOString(),
    };
  }

  const saved = await upsertCartDraftRepo(db, actor.userId, {
    kitchenId: parsed.kitchenId,
    mealSlot: parsed.mealSlot ?? null,
    serviceDate: parsed.serviceDate ?? null,
    items: parsed.items as unknown as NonNullable<Json>,
    promoCode: parsed.promoCode ?? null,
  });

  return {
    kitchenId: saved.kitchen_id,
    mealSlot: saved.meal_slot,
    serviceDate: saved.service_date,
    items: Array.isArray(saved.items) ? saved.items : [],
    promoCode: saved.promo_code,
    updatedAt: saved.updated_at,
  };
}

/** Deletes the caller's saved cart draft explicitly. */
export async function clearCallerCartDraft(client?: TypedSupabaseClient): Promise<void> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await deleteCartDraftByUserIdRepo(db, actor.userId);
}

/** Non-blocking cleanup helper called when an order is created from checkout. */
export async function tryClearUserCartDraft(
  userId: string,
  serviceClient?: TypedSupabaseClient
): Promise<void> {
  try {
    const svc = serviceClient ?? createServiceRoleClient();
    await deleteCartDraftByUserIdRepo(svc, userId);
  } catch {
    // Non-blocking cleanup must never fail order placement.
  }
}
