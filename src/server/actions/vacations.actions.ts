// src/server/actions/vacations.actions.ts
// Server Actions for Chef leave scheduling and upcoming leave cancellation.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  cancelChefVacation,
  scheduleChefVacation,
} from "@/server/domains/kitchens/vacations.service";

import type { ChefVacationView, ScheduleChefVacationResult } from "@/lib/domain/vacations.types";
import type { AppResult } from "@/lib/errors/app-error";

/** Schedules a kitchen leave range, auto-extends active tiffins, and notifies subscribers. */
export async function scheduleChefVacationAction(
  input: unknown
): Promise<AppResult<ScheduleChefVacationResult>> {
  return runServerAction(async () => {
    const result = await scheduleChefVacation(input);
    revalidatePath(routes.chef.profile);
    revalidatePath(routes.chef.prep);
    revalidatePath(routes.customer.subscriptions);
    return result;
  });
}

/** Cancels a future active leave date range for the authenticated chef's kitchen. */
export async function cancelChefVacationAction(
  input: unknown
): Promise<AppResult<ChefVacationView>> {
  return runServerAction(async () => {
    const updated = await cancelChefVacation(input);
    revalidatePath(routes.chef.profile);
    return updated;
  });
}
