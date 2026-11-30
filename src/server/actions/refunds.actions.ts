// src/server/actions/refunds.actions.ts
// Validated Next.js Server Actions for manual four-state customer/admin refund actions.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { cancelSubscriptionWithRefund } from "@/server/domains/operations/admin-ops.service";
import {
  approveManualRefundAsAdmin,
  processManualRefundAsAdmin,
  rejectManualRefundAsAdmin,
  requestCustomerManualRefund,
} from "@/server/domains/payments/refunds.service";

import type { AppResult } from "@/lib/errors/app-error";
import type {
  CancelSubscriptionAdminRpcResult,
  ManageManualRefundResult,
} from "@/server/data/repositories";

/**
 * Creates a customer-requested manual refund within remaining verified payment capacity.
 */
export async function requestManualRefundAction(
  input: unknown
): Promise<AppResult<ManageManualRefundResult>> {
  return runServerAction(async () => {
    const result = await requestCustomerManualRefund(input);
    revalidatePath(routes.customer.orders);
    revalidatePath(routes.customer.orderDetail(result.order_id));
    revalidatePath(routes.admin.refunds);
    return result;
  });
}

/**
 * Approves a requested manual refund (`requested -> approved`) as an `aal2` admin.
 */
export async function approveManualRefundAction(
  refundId: string,
  note?: string
): Promise<AppResult<ManageManualRefundResult>> {
  return runServerAction(async () => {
    const result = await approveManualRefundAsAdmin(refundId, note);
    revalidatePath(routes.admin.refunds);
    revalidatePath(routes.customer.orderDetail(result.order_id));
    return result;
  });
}

/**
 * Marks an approved refund manually paid (`approved -> processed`) as an `aal2` admin.
 */
export async function processManualRefundAction(
  input: unknown
): Promise<AppResult<ManageManualRefundResult>> {
  return runServerAction(async () => {
    const result = await processManualRefundAsAdmin(input);
    revalidatePath(routes.admin.refunds);
    revalidatePath(routes.customer.orderDetail(result.order_id));
    return result;
  });
}

/**
 * Rejects a requested manual refund (`requested -> rejected`) as an `aal2` admin.
 */
export async function rejectManualRefundAction(
  input: unknown
): Promise<AppResult<ManageManualRefundResult>> {
  return runServerAction(async () => {
    const result = await rejectManualRefundAsAdmin(input);
    revalidatePath(routes.admin.refunds);
    revalidatePath(routes.customer.orderDetail(result.order_id));
    return result;
  });
}

/** Cancels a tiffin subscription atomically with AAL2 pro-rata refund tracking. */
export async function cancelSubscriptionWithRefundAction(
  input: unknown
): Promise<AppResult<CancelSubscriptionAdminRpcResult>> {
  return runServerAction(async () => {
    const result = await cancelSubscriptionWithRefund(input);
    revalidatePath(routes.admin.dashboard);
    revalidatePath(routes.admin.refunds);
    revalidatePath(routes.customer.subscriptions);
    revalidatePath(routes.customer.subscriptionDetail(result.subscription_id));
    revalidatePath(routes.chef.prep);
    return result;
  });
}
