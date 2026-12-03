// src/server/data/repositories/favorites-cart.repo.ts
// Owner-scoped repositories for saved favorite_kitchens and persistent OAuth-safe cart_drafts.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Lists saved kitchen UUIDs for `userId`, ordered most recently favourited first. */
export async function listUserFavoriteKitchenIdsRepo(
  client: TypedSupabaseClient,
  userId: string
): Promise<string[]> {
  const { data, error } = await client
    .from("favorite_kitchens")
    .select("kitchen_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    throw mapPostgresError(error, "Unable to load favorite kitchens.");
  }
  return (data ?? []).map((row) => row.kitchen_id);
}

/** Toggles `kitchenId` in `favorite_kitchens` for `userId`, returning new active boolean state. */
export async function toggleFavoriteKitchenRepo(
  client: TypedSupabaseClient,
  userId: string,
  kitchenId: string
): Promise<{ readonly favorited: boolean }> {
  const { data: existing, error: lookupError } = await client
    .from("favorite_kitchens")
    .select("kitchen_id")
    .eq("user_id", userId)
    .eq("kitchen_id", kitchenId)
    .maybeSingle();

  if (lookupError) {
    throw mapPostgresError(lookupError, "Unable to inspect saved kitchen.");
  }

  if (existing) {
    const { error: delError } = await client
      .from("favorite_kitchens")
      .delete()
      .eq("user_id", userId)
      .eq("kitchen_id", kitchenId);

    if (delError) {
      throw mapPostgresError(delError, "Unable to remove kitchen from favorites.");
    }
    return { favorited: false };
  }

  const { error: insError } = await client
    .from("favorite_kitchens")
    .insert({ user_id: userId, kitchen_id: kitchenId });

  if (insError) {
    throw mapPostgresError(insError, "Unable to save kitchen to favorites.");
  }
  return { favorited: true };
}

/** Reads the caller's persistent cart draft row from `cart_drafts`, or `null` when empty. */
export async function getCartDraftByUserIdRepo(
  client: TypedSupabaseClient,
  userId: string
): Promise<Tables<"cart_drafts"> | null> {
  const { data, error } = await client
    .from("cart_drafts")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch cart draft.");
  }
  return data;
}

/** Upserts the authenticated user's persistent cart draft cleanly. */
export async function upsertCartDraftRepo(
  client: TypedSupabaseClient,
  userId: string,
  input: {
    readonly kitchenId: string | null;
    readonly mealSlot?: string | null | undefined;
    readonly serviceDate?: string | null | undefined;
    readonly items: NonNullable<Json>;
    readonly promoCode?: string | null | undefined;
  }
): Promise<Tables<"cart_drafts">> {
  const { data, error } = await client
    .from("cart_drafts")
    .upsert(
      {
        user_id: userId,
        kitchen_id: input.kitchenId,
        meal_slot: input.mealSlot ?? null,
        service_date: input.serviceDate ?? null,
        items: input.items,
        promo_code: input.promoCode ?? null,
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to save persistent cart draft.");
  }
  return data;
}

/** Deletes the caller's persistent cart draft after checkout completion or explicit clear. */
export async function deleteCartDraftByUserIdRepo(
  client: TypedSupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await client.from("cart_drafts").delete().eq("user_id", userId);
  if (error) {
    throw mapPostgresError(error, "Unable to clear cart draft.");
  }
}
