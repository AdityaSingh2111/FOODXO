// src/server/domains/payments/refunds.service.ts
// Strictly manual four-state refund workflow service with cumulative over-refund pre-checks and aal2 gates.
import "server-only";

import { z } from "zod";

import { evaluateRefundCapacity } from "@/lib/domain/policy.engine";
import { AppError } from "@/lib/errors/app-error";
import {
  adminProcessManualRefundSchema,
  adminRejectManualRefundSchema,
  createManualRefundRequestSchema,
  uuidSchema,
} from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  getOrderByIdWithItems,
  getOrderWalletReversedPaise,
  getPaymentByOrderId,
  listPendingManualRefunds,
  listPendingManualRefundsWithOrders,
  listRefundsByOrderId,
  manageManualRefund,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { resolveAuthorizedOrderForRead } from "@/server/domains/orders/orders.service";
import { notifyRefundTransition } from "@/server/domains/payments/payment-notifications";
import { computeNetCombinedRefundCeilingPaise } from "@/server/domains/payments/refund-capacity.helper";

import type { Tables } from "@/server/data/database.types";
import type {
  ManageManualRefundResult,
  OrderWithItems,
  PendingManualRefundWithOrder,
} from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const approveNoteSchema = z.string().trim().max(500).optional();

/**
 * Validates customer refund request against `evaluateRefundCapacity()` and submits `requested` state.
 */
export async function requestCustomerManualRefund(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<ManageManualRefundResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });

  const parsed = createManualRefundRequestSchema.parse(input);
  const order = await getOrderByIdWithItems(db, parsed.orderId);
  if (!order) {
    throw new AppError("NOT_FOUND", "Order not found.");
  }

  const isAdminAal2 = actor.roles.includes("admin") && actor.aal === "aal2";
  if (order.customer_id !== actor.userId && !isAdminAal2) {
    throw new AppError("FORBIDDEN", "Only the order owner or an aal2 admin may request a refund.");
  }

  const [payment, existingRefunds, walletReversedPaise] = await Promise.all([
    getPaymentByOrderId(db, parsed.orderId),
    listRefundsByOrderId(db, parsed.orderId),
    getOrderWalletReversedPaise(db, parsed.orderId),
  ]);

  if (!payment || payment.id !== parsed.paymentId) {
    throw new AppError("NOT_FOUND", "Matching payment record not found for order.");
  }

  if (payment.status !== "verified") {
    throw new AppError(
      "INVALID_STATE_TRANSITION",
      "Refunds can only be requested against a verified payment."
    );
  }

  const netRefundableCeiling = computeNetCombinedRefundCeilingPaise({
    paymentAmountPaise: payment.amount_paise,
    totalOrderOrSubPaise: order.grand_total_paise ?? payment.amount_paise,
    walletReversedPaise,
  });

  const capacity = evaluateRefundCapacity(
    netRefundableCeiling,
    existingRefunds.map((refund) => ({
      status: refund.status,
      amountPaise: refund.amount_paise,
    })),
    parsed.amountPaise
  );

  if (!capacity.ok) {
    throw new AppError(capacity.error.code, capacity.error.message, capacity.error.details);
  }

  const result = await manageManualRefund(db, {
    action: "request",
    orderId: parsed.orderId,
    amountPaise: parsed.amountPaise,
    reasonCode: parsed.reasonCode,
    reasonNote: parsed.reasonNote,
    idempotencyKey: parsed.idempotencyKey,
  });
  if (!result.idempotent_replay) {
    await notifyRefundTransition({
      action: "requested",
      result,
      customerId: order.customer_id,
      orderNumber: order.order_number,
    });
  }
  return result;
}

/**
 * Lists `requested` and `approved` manual refunds for `aal2` admin operations.
 */
export async function listPendingManualRefundsForAdmin(
  client?: TypedSupabaseClient
): Promise<Tables<"refunds">[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });
  return listPendingManualRefunds(db);
}

/**
 * Lists `requested` and `approved` manual refunds with order/payment references for `aal2` admin operations.
 */
export async function listPendingManualRefundQueueForAdmin(
  client?: TypedSupabaseClient
): Promise<PendingManualRefundWithOrder[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });
  return listPendingManualRefundsWithOrders(db);
}

/**
 * Transitions a `requested` refund to `approved` (`aal2` admin required).
 */
export async function approveManualRefundAsAdmin(
  refundId: string,
  note?: string,
  client?: TypedSupabaseClient
): Promise<ManageManualRefundResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const validatedId = uuidSchema.parse(refundId);
  const validatedNote = approveNoteSchema.parse(note);

  const result = await manageManualRefund(db, {
    action: "approve",
    refundId: validatedId,
    ...(validatedNote ? { adminNotes: validatedNote } : {}),
  });
  await notifyRefundTransition({ action: "approved", result });
  return result;
}

/**
 * Records manual bank execution of an `approved` refund (`approved -> processed`) with required external reference.
 */
export async function processManualRefundAsAdmin(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<ManageManualRefundResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const parsed = adminProcessManualRefundSchema.parse(input);
  const result = await manageManualRefund(db, {
    action: "process",
    refundId: parsed.refundId,
    externalRefundReference: parsed.externalRefundReference,
    adminNotes: parsed.adminNotes,
  });
  await notifyRefundTransition({ action: "processed", result });
  return result;
}

/**
 * Rejects a `requested` refund (`requested -> rejected`), freeing cumulative capacity.
 */
export async function rejectManualRefundAsAdmin(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<ManageManualRefundResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const parsed = adminRejectManualRefundSchema.parse(input);
  const result = await manageManualRefund(db, {
    action: "reject",
    refundId: parsed.refundId,
    adminNotes: parsed.adminNotes,
  });
  await notifyRefundTransition({
    action: "rejected",
    result,
    reasonNote: parsed.adminNotes,
  });
  return result;
}

/**
 * Lists all manual refund rows for `orderId` after verifying caller order ownership/role access.
 */
export async function listAuthorizedOrderRefunds(
  orderId: string,
  client?: TypedSupabaseClient,
  authorizedOrder?: OrderWithItems
): Promise<Tables<"refunds">[]> {
  const { db, order } = await resolveAuthorizedOrderForRead(orderId, client, authorizedOrder);
  return listRefundsByOrderId(db, order.id);
}
