// src/server/domains/payments/razorpay-webhook.service.ts
// Raw-body HMAC-SHA256 Razorpay webhook processor with idempotent deduplication and audit trail.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import {
  applyRazorpayPaymentVerifiedRpc,
  applyRazorpayRefundProcessedRpc,
  claimOrReadWebhookEvent,
  markWebhookEventStatus,
  recordRazorpayAttemptFailure,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import {
  notifyRazorpayPaymentConfirmed,
  notifyRazorpayRefundProcessed,
  notifyWebhookProcessingFailed,
} from "@/server/domains/payments/razorpay-notifications";
import {
  deriveDeterministicWebhookEventId,
  isRazorpayWebhookSecretConfigured,
  verifyRazorpayWebhookSignature,
} from "@/server/integrations/payments/razorpay.crypto";

import type { Json } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface HandleRazorpayWebhookResult {
  readonly statusCode: number;
  readonly body: {
    readonly ok: boolean;
    readonly duplicate?: boolean | undefined;
    readonly ignored?: boolean | undefined;
    readonly applied?: boolean | undefined;
    readonly error?: string | undefined;
  };
}

const paymentEntitySchema = z.object({
  id: z.string().min(4),
  order_id: z.string().nullable().optional(),
  status: z.string().optional(),
  amount: z.number().int().positive(),
  currency: z.string().min(3),
  fee: z.number().int().nonnegative().nullable().optional(),
  tax: z.number().int().nonnegative().nullable().optional(),
  error_description: z.string().nullable().optional(),
  error_reason: z.string().nullable().optional(),
});

const orderEntitySchema = z.object({
  id: z.string().min(4),
  amount: z.number().int().positive().optional(),
  currency: z.string().min(3).optional(),
});

const refundEntitySchema = z.object({
  id: z.string().min(4),
  payment_id: z.string().min(4),
  amount: z.number().int().positive(),
  status: z.string().optional(),
});

const webhookEnvelopeSchema = z.object({
  event: z.string().min(2),
  created_at: z.number().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

function readEntity<T>(
  payload: Record<string, unknown> | undefined,
  key: string,
  schema: z.ZodType<T>
): T | null {
  const container = payload?.[key];
  if (typeof container !== "object" || container === null || !("entity" in container)) {
    return null;
  }
  const parsed = schema.safeParse((container as { readonly entity?: unknown }).entity);
  return parsed.success ? parsed.data : null;
}

/**
 * Processes a signed Razorpay webhook request from raw body bytes (`503` unconfigured,
 * `401` invalid signature, `200` processed/duplicate/ignored, `500` transient failure).
 */
export async function handleRazorpayWebhook(
  input: {
    readonly rawBody: string;
    readonly signatureHeader: string | null;
    readonly eventIdHeader: string | null;
  },
  serviceClient?: TypedSupabaseClient
): Promise<HandleRazorpayWebhookResult> {
  if (!isRazorpayWebhookSecretConfigured()) {
    return {
      statusCode: 503,
      body: { ok: false, error: "Webhook verification secret is not configured." },
    };
  }

  if (
    !verifyRazorpayWebhookSignature({
      rawBody: input.rawBody,
      signatureHeader: input.signatureHeader,
    })
  ) {
    return { statusCode: 401, body: { ok: false, error: "Invalid webhook signature." } };
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(input.rawBody);
  } catch {
    return { statusCode: 400, body: { ok: false, error: "Invalid webhook JSON payload." } };
  }

  const parsedEnvelope = webhookEnvelopeSchema.safeParse(rawJson);
  if (!parsedEnvelope.success) {
    return { statusCode: 400, body: { ok: false, error: "Malformed webhook event envelope." } };
  }

  const envelope = parsedEnvelope.data;
  const paymentEntity = readEntity(envelope.payload, "payment", paymentEntitySchema);
  const orderEntity = readEntity(envelope.payload, "order", orderEntitySchema);
  const refundEntity = readEntity(envelope.payload, "refund", refundEntitySchema);

  const entityId = paymentEntity?.id ?? refundEntity?.id ?? orderEntity?.id ?? null;
  const externalEventId =
    input.eventIdHeader?.trim() ||
    deriveDeterministicWebhookEventId(envelope.event, entityId, envelope.created_at);

  const svc = serviceClient ?? createServiceRoleClient();
  const safeJson = rawJson as NonNullable<Json>; // Verified valid parsed JSON above.
  const claimed = await claimOrReadWebhookEvent(svc, {
    provider: "razorpay",
    externalEventId,
    eventType: envelope.event,
    payload: safeJson,
  });

  if (claimed.alreadyProcessed) {
    return { statusCode: 200, body: { ok: true, duplicate: true } };
  }

  try {
    if (envelope.event === "payment.captured" || envelope.event === "order.paid") {
      const rzpOrderId = paymentEntity?.order_id ?? orderEntity?.id ?? "";
      const rzpPaymentId = paymentEntity?.id ?? "";
      if (!rzpOrderId || !rzpPaymentId) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Missing Razorpay order_id or payment_id in payload."
        );
      }
      if (paymentEntity?.status && paymentEntity.status !== "captured") {
        await markWebhookEventStatus(svc, { webhookId: claimed.row.id, status: "ignored" });
        return { statusCode: 200, body: { ok: true, ignored: true } };
      }

      const rpcRes = await applyRazorpayPaymentVerifiedRpc(svc, {
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        amountPaise: paymentEntity?.amount ?? orderEntity?.amount ?? 0,
        currency: paymentEntity?.currency ?? orderEntity?.currency ?? "INR",
        gatewayFeePaise: paymentEntity?.fee ?? 0,
        gatewayTaxPaise: paymentEntity?.tax ?? 0,
        eventId: externalEventId,
      });

      await markWebhookEventStatus(svc, { webhookId: claimed.row.id, status: "processed" });

      if (rpcRes.applied) {
        scheduleAfterTask(async () => {
          await notifyRazorpayPaymentConfirmed(rpcRes, svc);
        });
      }

      return { statusCode: 200, body: { ok: true, applied: rpcRes.applied } };
    }

    if (envelope.event === "payment.failed") {
      const rzpOrderId = paymentEntity?.order_id ?? orderEntity?.id;
      if (rzpOrderId) {
        const reason =
          paymentEntity?.error_description ??
          paymentEntity?.error_reason ??
          "Payment attempt failed at gateway.";
        await recordRazorpayAttemptFailure(svc, { razorpayOrderId: rzpOrderId, reason });
      }
      await markWebhookEventStatus(svc, { webhookId: claimed.row.id, status: "processed" });
      return { statusCode: 200, body: { ok: true, applied: true } };
    }

    if (envelope.event === "refund.processed" || envelope.event === "refund.failed") {
      if (!refundEntity) {
        throw new AppError("VALIDATION_ERROR", "Missing refund entity in refund webhook.");
      }
      const rpcRes = await applyRazorpayRefundProcessedRpc(svc, {
        razorpayPaymentId: refundEntity.payment_id,
        razorpayRefundId: refundEntity.id,
        amountPaise: refundEntity.amount,
        status: envelope.event === "refund.processed" ? "processed" : "failed",
      });

      await markWebhookEventStatus(svc, { webhookId: claimed.row.id, status: "processed" });

      if (rpcRes.applied && (rpcRes.status === "processed" || rpcRes.status === "failed")) {
        scheduleAfterTask(async () => {
          await notifyRazorpayRefundProcessed(rpcRes, svc);
        });
      }

      return { statusCode: 200, body: { ok: true, applied: rpcRes.applied } };
    }

    await markWebhookEventStatus(svc, { webhookId: claimed.row.id, status: "ignored" });
    return { statusCode: 200, body: { ok: true, ignored: true } };
  } catch (error: unknown) {
    const safeMsg =
      error instanceof Error ? error.message.slice(0, 380) : "Unexpected webhook failure.";
    await markWebhookEventStatus(svc, {
      webhookId: claimed.row.id,
      status: "failed",
      errorMessage: safeMsg,
    }).catch(() => undefined);

    scheduleAfterTask(async () => {
      await notifyWebhookProcessingFailed(
        {
          webhookId: claimed.row.id,
          eventType: envelope.event,
          externalEventId,
          errorMessage: safeMsg,
        },
        svc
      );
    });

    return { statusCode: 500, body: { ok: false, error: safeMsg } };
  }
}
