// src/server/integrations/payments/razorpay.crypto.ts
// Zero-dependency HMAC-SHA256 signatures, Basic Auth builder, and deterministic event-ID helpers.
import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { getServerEnv } from "@/config/env.server";

function constantTimeHexEqual(expectedHex: string, providedHex: string): boolean {
  const normalizedProvided = providedHex.trim().toLowerCase();
  if (!/^[a-f0-9]+$/.test(normalizedProvided) || normalizedProvided.length % 2 !== 0) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "hex");
  const providedBuf = Buffer.from(normalizedProvided, "hex");
  if (expectedBuf.length === 0 || expectedBuf.length !== providedBuf.length) {
    timingSafeEqual(expectedBuf, expectedBuf);
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}

/** Returns whether a non-empty `RAZORPAY_WEBHOOK_SECRET` is configured in the server env. */
export function isRazorpayWebhookSecretConfigured(): boolean {
  return Boolean(getServerEnv().RAZORPAY_WEBHOOK_SECRET?.trim());
}

/**
 * Verifies Razorpay Standard Checkout completion signature (`order_id|payment_id`)
 * against `RAZORPAY_KEY_SECRET` using constant-time `timingSafeEqual`.
 */
export function verifyRazorpayCheckoutSignature(input: {
  readonly razorpayOrderId: string;
  readonly razorpayPaymentId: string;
  readonly signature: string;
  readonly keySecretOverride?: string | undefined;
}): boolean {
  const secret = input.keySecretOverride?.trim() || getServerEnv().RAZORPAY_KEY_SECRET?.trim();
  if (!secret || !input.razorpayOrderId.trim() || !input.razorpayPaymentId.trim()) {
    return false;
  }

  const payload = `${input.razorpayOrderId.trim()}|${input.razorpayPaymentId.trim()}`;
  const expectedHex = createHmac("sha256", secret).update(payload, "utf8").digest("hex");
  return constantTimeHexEqual(expectedHex, input.signature);
}

/**
 * Verifies Razorpay raw HTTP webhook body against `x-razorpay-signature` and `RAZORPAY_WEBHOOK_SECRET`
 * using constant-time `timingSafeEqual`. Never parse JSON before calling this check.
 */
export function verifyRazorpayWebhookSignature(input: {
  readonly rawBody: string;
  readonly signatureHeader: string | null | undefined;
  readonly webhookSecretOverride?: string | undefined;
}): boolean {
  const secret =
    input.webhookSecretOverride?.trim() || getServerEnv().RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret || !input.signatureHeader) {
    return false;
  }

  const expectedHex = createHmac("sha256", secret).update(input.rawBody, "utf8").digest("hex");
  return constantTimeHexEqual(expectedHex, input.signatureHeader);
}

/** Encodes `RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET` as an HTTP Basic Auth header value. */
export function buildRazorpayBasicAuthHeader(keyId: string, keySecret: string): string {
  const encoded = Buffer.from(`${keyId}:${keySecret}`, "utf8").toString("base64");
  return `Basic ${encoded}`;
}

/** Derives a deterministic fallback event ID when `x-razorpay-event-id` is absent. */
export function deriveDeterministicWebhookEventId(
  eventType: string,
  entityId: string | null | undefined,
  createdAt: number | string | null | undefined
): string {
  const digest = createHash("sha256")
    .update(`${eventType}|${entityId ?? "unknown"}|${String(createdAt ?? "")}`, "utf8")
    .digest("hex")
    .slice(0, 40);
  return `rzp-det-${digest}`;
}

