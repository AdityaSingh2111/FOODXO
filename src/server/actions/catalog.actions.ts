// src/server/actions/catalog.actions.ts
// Validated Next.js Server Actions for chef dishes, daily schedules, and order acceptance state.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { resolveAndRevalidateSeoSurface } from "@/server/cache/seo-revalidation";
import { publishChefSchedule, upsertChefMenuItem } from "@/server/domains/catalog/catalog.service";
import {
  toggleChefAcceptingOrders,
  updateChefKitchenCoverImage,
} from "@/server/domains/kitchens/kitchens.service";

import type { AppResult } from "@/lib/errors/app-error";
import type { Tables } from "@/server/data/database.types";
import type { CreatedScheduleWithItems } from "@/server/data/repositories";

/**
 * Creates or updates a reusable dish belonging to the authenticated chef's kitchen.
 */
export async function upsertMenuItemAction(
  input: unknown
): Promise<AppResult<Tables<"menu_items">>> {
  return runServerAction(async () => {
    const item = await upsertChefMenuItem(input);
    await resolveAndRevalidateSeoSurface({ kitchenId: item.kitchen_id });
    revalidatePath(routes.chef.menu);
    return item;
  });
}

/**
 * Publishes an IST date-scoped daily meal schedule for the authenticated chef's approved kitchen.
 */
export async function publishScheduleAction(
  input: unknown
): Promise<AppResult<CreatedScheduleWithItems>> {
  return runServerAction(async () => {
    const published = await publishChefSchedule(input);
    await resolveAndRevalidateSeoSurface({ kitchenId: published.schedule.kitchen_id });
    revalidatePath(routes.chef.schedules);
    return published;
  });
}

/**
 * Enables or pauses incoming order acceptance for the authenticated chef's kitchen.
 */
export async function toggleKitchenAcceptingOrdersAction(
  isAcceptingOrders: boolean
): Promise<AppResult<Tables<"kitchens">>> {
  return runServerAction(async () => {
    const updated = await toggleChefAcceptingOrders(isAcceptingOrders);
    await resolveAndRevalidateSeoSurface({
      kitchenSlug: updated.slug,
      localityId: updated.locality_id,
    });
    revalidatePath(routes.chef.dashboard);
    return updated;
  });
}

/**
 * Sets or clears the public Home Kitchen Workspace photo URL for the authenticated chef's kitchen.
 */
export async function updateKitchenCoverImageAction(
  coverImageUrl: string | null
): Promise<AppResult<Tables<"kitchens">>> {
  return runServerAction(async () => {
    const updated = await updateChefKitchenCoverImage(coverImageUrl);
    await resolveAndRevalidateSeoSurface({
      kitchenSlug: updated.slug,
      localityId: updated.locality_id,
    });
    revalidatePath(routes.chef.dashboard);
    return updated;
  });
}
