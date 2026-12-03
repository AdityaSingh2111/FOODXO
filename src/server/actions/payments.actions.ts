// src/server/actions/payments.actions.ts
// Validated Next.js Server Actions for Stage-1 manual UPI UTR capture and admin aal2 verification.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  submitCustomerManualUpiUtr,
  verifyManualUpiPaymentAsAdmin,
} from "@/server/domains/payments/payments.service";
import {
  createGatewayOrderForExistingOrder,
  switchOrderToManualUpi,
} from "@/server/domains/payments/razorpay-checkout.service";

import type { AppResult } from "@/lib/errors/app-error";
import type {
  SubmitManualUpiUtrResult,
  VerifyManualUpiPaymentResult,
} from "@/server/data/repositories";
import type { RazorpayLaunchPayload } from "@/server/domains/payments/razorpay-checkout.service";

/**
 * Submits a customer 12-digit UPI UTR reference (never auto-confirms payment).
 */
export async function submitManualUpiUtrAction(
  input: unknown
): Promise<AppResult<SubmitManualUpiUtrResult>> {
  return runServerAction(async () => {
    const result = await submitCustomerManualUpiUtr(input);
    revalidatePath(routes.customer.orders);
    revalidatePath(routes.customer.orderDetail(result.order_id));
    revalidatePath(routes.admin.payments);
    return result;
  });
}

/**
 * Confirms or rejects a submitted manual UPI payment as an `aal2` admin.
 */
export async function verifyManualUpiPaymentAction(
  input: unknown
): Promise<AppResult<VerifyManualUpiPaymentResult>> {
  return runServerAction(async () => {
    const result = await verifyManualUpiPaymentAsAdmin(input);
    revalidatePath(routes.admin.payments);
    revalidatePath(routes.customer.orderDetail(result.order_id));
    revalidatePath(routes.chef.orders);
    return result;
  });
}

/** Creates or reuses an authoritative Razorpay order for an awaiting-payment order. */
export async function createRazorpayOrderForExistingOrderAction(
  orderId: string
): Promise<AppResult<RazorpayLaunchPayload>> {
  return runServerAction(async () => {
    const launch = await createGatewayOrderForExistingOrder(orderId);
    revalidatePath(routes.customer.orderDetail(orderId));
    return launch;
  });
}

/** Switches an awaiting-payment order back to Manual UPI fallback cleanly. */
export async function switchOrderToManualUpiAction(orderId: string): Promise<AppResult<void>> {
  return runServerAction(async () => {
    await switchOrderToManualUpi(orderId);
    revalidatePath(routes.customer.orderDetail(orderId));
  });
}
