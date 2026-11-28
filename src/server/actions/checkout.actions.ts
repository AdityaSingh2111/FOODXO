// src/server/actions/checkout.actions.ts
// Validated Next.js Server Action coordinating checkout orchestration cleanly for Client Components.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { placeManualUpiOrder } from "@/server/orchestrators/checkout.orchestrator";

import type { AppResult } from "@/lib/errors/app-error";
import type { PlaceManualUpiOrderResult } from "@/server/orchestrators/checkout.orchestrator";

/**
 * Reserves stock, computes authoritative totals, and initiates a manual UPI checkout order.
 */
export async function placeOrderAction(
  input: unknown
): Promise<AppResult<PlaceManualUpiOrderResult>> {
  return runServerAction(async () => {
    const placed = await placeManualUpiOrder(input);
    revalidatePath(routes.customer.orders);
    revalidatePath(routes.public.kitchens);
    return placed;
  });
}
