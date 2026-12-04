// src/server/data/repositories/catalog-items.repo.ts
// Kitchen dish list and upsert repository operations extracted cleanly alongside schedule queries.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { UpsertMenuItemInput } from "@/server/data/repositories/catalog.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Lists dish definitions belonging to `kitchenId`, filtering to active dishes by default.
 */
export async function listKitchenMenuItems(
  client: TypedSupabaseClient,
  kitchenId: string,
  includeInactive = false
): Promise<Tables<"menu_items">[]> {
  let query = client.from("menu_items").select("*").eq("kitchen_id", kitchenId);
  if (!includeInactive) query = query.eq("is_active", true);

  const { data, error } = await query
    .order("category", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw mapPostgresError(error, "Unable to list kitchen menu items.");
  return data ?? [];
}

/**
 * Creates a new dish or updates an existing dish scoped to `kitchenId`.
 */
export async function upsertMenuItem(
  client: TypedSupabaseClient,
  input: UpsertMenuItemInput
): Promise<Tables<"menu_items">> {
  const payload = {
    name: input.name,
    description: input.description,
    portion_description: input.portionDescription,
    category: input.category,
    dietary_type: input.dietaryType,
    allergen_tags: [...input.allergenTags],
    base_price_paise: input.basePricePaise,
    packaging_fee_paise: input.packagingFeePaise,
    ...(input.photoUrl !== undefined ? { photo_url: input.photoUrl } : {}),
    ...(input.isActive !== undefined ? { is_active: input.isActive } : {}),
  };

  if (input.id) {
    const { data, error } = await client
      .from("menu_items")
      .update(payload)
      .eq("id", input.id)
      .eq("kitchen_id", input.kitchenId)
      .select("*")
      .single();
    if (error) throw mapPostgresError(error, "Unable to update menu item.");
    return data;
  }

  const { data, error } = await client
    .from("menu_items")
    .insert({ kitchen_id: input.kitchenId, ...payload })
    .select("*")
    .single();
  if (error) throw mapPostgresError(error, "Unable to create menu item.");
  return data;
}
