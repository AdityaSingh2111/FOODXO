// src/server/actions/location.actions.ts
// Validated Next.js Server Action for unserviceable-area demand waitlist submissions.
"use server";

import { runServerAction } from "@/server/actions/action-result";
import { submitLocationDemandWaitlist } from "@/server/domains/location/location.service";

import type { AppResult } from "@/lib/errors/app-error";

/**
 * Validates coordinates and contact email, then records demand interest for an unserviceable area.
 */
export async function submitLocationWaitlistAction(
  input: unknown
): Promise<AppResult<{ readonly id: string; readonly areaLabel: string }>> {
  return runServerAction(async () => submitLocationDemandWaitlist(input));
}
