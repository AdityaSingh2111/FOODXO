// src/server/domains/payments/payments.service.ts
// Stage-1 manual UPI payment workflows: customer 12-digit UTR capture and aal2 admin verification.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { adminVerifyManualUpiSchema, submitManualUpiUtrSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  getPaymentByOrderId,
  listPendingManualUpiPayments,
  listPendingManualUpiPaymentsWithOrders,
  submitManualUpiUtr,
  verifyManualUpiPayment,
  withServerIdempotency,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { resolveAuthorizedOrderForRead } from "@/server/domains/orders/orders.service";
import {
  notifyManualUpiVerified,
  notifyManualUtrSubmitted,
} from "@/server/domains/payments/payment-notifications";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { Tables } from "@/server/data/database.types";
import type {
  OrderWithItems,
  PendingManualUpiPaymentWithOrder,
  SubmitManualUpiUtrResult,
  VerifyManualUpiPaymentResult,
} from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Validates and submits a customer's 12-digit UTR for a manual UPI payment.
 * Records a pending `submitted` reference only; never confirms payment.
 */
export async function submitCustomerManualUpiUtr(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<SubmitManualUpiUtrResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `payments:utr:user:${actor.userId}`, limit: 10, windowSeconds: 300 },
    "Too many UTR submissions. Please wait a few minutes before retrying."
  );
  const parsed = submitManualUpiUtrSchema.parse(input);

  const executeSubmission = async (): Promise<SubmitManualUpiUtrResult> => {
    const orderPayment = await getPaymentByOrderId(db, parsed.orderId);
    if (!orderPayment) {
      throw new AppError("NOT_FOUND", "Payment record not found for the specified order.");
    }
    if (orderPayment.id !== parsed.paymentId) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Payment identifier does not match the specified order."
      );
    }

    const submitted = await submitManualUpiUtr(db, {
      paymentId: parsed.paymentId,
      utr: parsed.utr,
      ...(parsed.idempotencyKey ? { idempotencyKey: parsed.idempotencyKey } : {}),
    });
    await notifyManualUtrSubmitted(actor.userId, submitted);
    return submitted;
  };

  if (parsed.idempotencyKey) {
    return withServerIdempotency(parsed.idempotencyKey, actor.userId, executeSubmission, {
      client: db,
      operation: "payments.submit_utr",
    });
  }

  return executeSubmission();
}

/**
 * Lists submitted and under-review manual UPI payments awaiting `aal2` admin verification.
 */
export async function listPendingManualUpiPaymentsForAdmin(
  client?: TypedSupabaseClient
): Promise<Tables<"payments">[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });
  return listPendingManualUpiPayments(db);
}

/**
 * Lists submitted and under-review manual UPI payments with order numbers for `aal2` admin verification.
 */
export async function listPendingManualUpiQueueForAdmin(
  client?: TypedSupabaseClient
): Promise<PendingManualUpiPaymentWithOrder[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });
  return listPendingManualUpiPaymentsWithOrders(db);
}

/**
 * Confirms (`verified`) or rejects (`rejected`) a manual UPI submission as an `aal2` admin.
 */
export async function verifyManualUpiPaymentAsAdmin(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<VerifyManualUpiPaymentResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const parsed = adminVerifyManualUpiSchema.parse(input);
  const result = await verifyManualUpiPayment(db, {
    paymentId: parsed.paymentId,
    decision: parsed.decision,
    note: parsed.verificationNote,
  });
  await notifyManualUpiVerified(result, parsed.verificationNote);
  return result;
}

/**
 * Fetches the latest payment record associated with `orderId` after verifying order access.
 */
export async function getAuthorizedOrderPayment(
  orderId: string,
  client?: TypedSupabaseClient,
  authorizedOrder?: OrderWithItems
): Promise<Tables<"payments"> | null> {
  const { db, order } = await resolveAuthorizedOrderForRead(orderId, client, authorizedOrder);
  return getPaymentByOrderId(db, order.id);
}
