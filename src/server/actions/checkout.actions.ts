// src/server/actions/checkout.actions.ts
// Validated Next.js Server Action coordinating checkout orchestration cleanly for Client Components.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { placeManualUpiOrder } from "@/server/orchestrators/checkout.orchestrator";
import { initiateRazorpayOrderCheckout } from "@/server/orchestrators/razorpay-checkout.orchestrator";

import type { AppResult } from "@/lib/errors/app-error";
import type { RazorpayLaunchPayload } from "@/server/domains/payments/razorpay-checkout.service";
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

/**
 * Reserves stock, creates a server-computed order, and creates a matching Razorpay order.
 */
export async function initiateRazorpayOrderCheckoutAction(
  input: unknown
): Promise<AppResult<RazorpayLaunchPayload>> {
  return runServerAction(async () => {
    const launch = await initiateRazorpayOrderCheckout(input);
    revalidatePath(routes.customer.orders);
    revalidatePath(routes.public.kitchens);
    return launch;
  });
}
