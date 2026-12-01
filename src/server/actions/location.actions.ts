// src/server/actions/location.actions.ts
// Validated Next.js Server Action for unserviceable-area demand waitlist submissions.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { submitLocationDemandWaitlist } from "@/server/domains/location/location.service";

import type { AppResult } from "@/lib/errors/app-error";

/**
 * Validates coordinates and contact email, then records demand interest for an unserviceable area.
 */
export async function submitLocationWaitlistAction(
  input: unknown
): Promise<AppResult<{ readonly id: string; readonly areaLabel: string }>> {
  return runServerAction(async () => {
    const result = await submitLocationDemandWaitlist(input);
    revalidatePath(routes.public.home);
    revalidatePath(routes.public.kitchens);
    return result;
  });
}
