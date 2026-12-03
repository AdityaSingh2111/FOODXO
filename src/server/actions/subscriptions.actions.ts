// src/server/actions/subscriptions.actions.ts
// Validated Next.js Server Actions for customer tiffin subscriptions and admin payment verification.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  createCustomerSubscription,
  submitCustomerSubscriptionUtr,
  toggleCustomerMealSkip,
  verifySubscriptionPaymentAsAdmin,
} from "@/server/domains/subscriptions/subscriptions.service";
import { initiateRazorpaySubscriptionCheckout } from "@/server/orchestrators/razorpay-checkout.orchestrator";

import type { AppResult } from "@/lib/errors/app-error";
import type {
  CreateSubscriptionRpcResult,
  SubmitSubscriptionUtrRpcResult,
  ToggleMealSkipRpcResult,
  VerifySubscriptionPaymentRpcResult,
} from "@/server/data/repositories";
import type { RazorpayLaunchPayload } from "@/server/domains/payments/razorpay-checkout.service";

/** Creates a tiffin subscription and redirects payment via upfront manual UPI QR. */
export async function createSubscriptionAction(
  input: unknown
): Promise<AppResult<CreateSubscriptionRpcResult>> {
  return runServerAction(async () => {
    const result = await createCustomerSubscription(input);
    revalidatePath(routes.customer.subscriptions);
    revalidatePath(routes.customer.subscriptionDetail(result.subscription_id));
    return result;
  });
}

/** Records a customer's 12-digit UPI UTR reference for an awaiting-payment subscription. */
export async function submitSubscriptionUtrAction(
  input: unknown
): Promise<AppResult<SubmitSubscriptionUtrRpcResult>> {
  return runServerAction(async () => {
    const result = await submitCustomerSubscriptionUtr(input);
    revalidatePath(routes.customer.subscriptions);
    revalidatePath(routes.customer.subscriptionDetail(result.subscription_id));
    revalidatePath(routes.admin.payments);
    return result;
  });
}

/** Skips a scheduled meal or restores a skipped meal before cut-off, updating Mon-Sat rollover. */
export async function toggleMealSkipAction(
  input: unknown,
  subscriptionId?: string
): Promise<AppResult<ToggleMealSkipRpcResult>> {
  return runServerAction(async () => {
    const result = await toggleCustomerMealSkip(input);
    revalidatePath(routes.customer.subscriptions);
    if (subscriptionId) {
      revalidatePath(routes.customer.subscriptionDetail(subscriptionId));
    }
    return result;
  });
}

/** Approves or rejects a submitted subscription UPI UTR entry as an `aal2` admin. */
export async function verifySubscriptionPaymentAction(
  input: unknown
): Promise<AppResult<VerifySubscriptionPaymentRpcResult>> {
  return runServerAction(async () => {
    const result = await verifySubscriptionPaymentAsAdmin(input);
    revalidatePath(routes.admin.payments);
    revalidatePath(routes.customer.subscriptions);
    revalidatePath(routes.customer.subscriptionDetail(result.subscription_id));
    return result;
  });
}

/** Initiates or resumes an authoritative Razorpay order for a tiffin subscription. */
export async function initiateRazorpaySubscriptionCheckoutAction(
  input: unknown
): Promise<AppResult<RazorpayLaunchPayload>> {
  return runServerAction(async () => {
    const launch = await initiateRazorpaySubscriptionCheckout(input);
    revalidatePath(routes.customer.subscriptions);
    revalidatePath(routes.customer.subscriptionDetail(launch.targetId));
    return launch;
  });
}
