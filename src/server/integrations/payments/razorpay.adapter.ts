// src/server/integrations/payments/razorpay.adapter.ts
// Zero-dependency HTTPS adapter for Razorpay Orders & Payments REST APIs via native fetch().
import "server-only";

import { z } from "zod";

import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors/app-error";
import { buildRazorpayBasicAuthHeader } from "@/server/integrations/payments/razorpay.crypto";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";
const RAZORPAY_TIMEOUT_MS = 10_000;

const razorpayOrderResponseSchema = z.object({
  id: z.string().min(4),
  amount: z.number().int().positive(),
  currency: z.string().min(3),
  receipt: z.string().nullable().optional(),
  status: z.string(),
});

const razorpayPaymentEntitySchema = z.object({
  id: z.string().min(4),
  order_id: z.string().nullable().optional(),
  status: z.string(),
  amount: z.number().int().nonnegative(),
  currency: z.string().min(3),
  fee: z.number().int().nonnegative().nullable().optional(),
  tax: z.number().int().nonnegative().nullable().optional(),
  error_description: z.string().nullable().optional(),
  method: z.string().nullable().optional(),
});

const razorpayOrderPaymentsListSchema = z.object({
  items: z.array(razorpayPaymentEntitySchema),
});

export type RazorpayOrderDto = z.infer<typeof razorpayOrderResponseSchema>;
export type RazorpayPaymentEntityDto = z.infer<typeof razorpayPaymentEntitySchema>;

/** Returns whether both `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are configured. */
export function isRazorpayConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.RAZORPAY_KEY_ID?.trim() && env.RAZORPAY_KEY_SECRET?.trim());
}

export { createRazorpayRefund } from "./razorpay-refund.adapter";
export type { CreateRazorpayRefundInput, RazorpayRefundDto } from "./razorpay-refund.adapter";

/** Reads and validates required Razorpay Key ID & Secret from server environment. */
export function getRazorpayCredentials(): { readonly keyId: string; readonly keySecret: string } {
  const env = getServerEnv();
  const keyId = env.RAZORPAY_KEY_ID?.trim();
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new AppError("CONFLICT", "Automated Razorpay gateway credentials are not configured.");
  }
  return { keyId, keySecret };
}

/**
 * Creates a server-authoritative Razorpay Order in INR integer paise with Basic Auth
 * and a strict 10s network timeout.
 */
export async function createRazorpayOrder(input: {
  readonly amountPaise: number;
  readonly receipt: string;
  readonly notes?: Readonly<Record<string, string>> | undefined;
}): Promise<RazorpayOrderDto> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new AppError("VALIDATION_ERROR", "Razorpay order amount must be positive integer paise.");
  }

  const { keyId, keySecret } = getRazorpayCredentials();

  let response: Response;
  try {
    response = await fetch(`${RAZORPAY_API_BASE}/orders`, {
      method: "POST",
      headers: {
        Authorization: buildRazorpayBasicAuthHeader(keyId, keySecret),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: "INR",
        receipt: input.receipt.trim().slice(0, 40),
        notes: input.notes ?? {},
      }),
      signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
    });
  } catch (error: unknown) {
    const isAbort = error instanceof Error && error.name === "TimeoutError";
    throw new AppError(
      "INTERNAL_ERROR",
      isAbort
        ? "Razorpay order request timed out. You may switch to Manual UPI."
        : "Unable to reach Razorpay right now. Please retry or use Manual UPI."
    );
  }

  if (!response.ok) {
    throw new AppError(
      "INTERNAL_ERROR",
      `Payment gateway rejected order initiation (HTTP ${String(response.status)}).`
    );
  }

  const json: unknown = await response.json();
  const parsed = razorpayOrderResponseSchema.safeParse(json);
  if (!parsed.success || parsed.data.currency !== "INR") {
    throw new AppError("INTERNAL_ERROR", "Malformed order response received from payment gateway.");
  }
  if (parsed.data.amount !== input.amountPaise) {
    throw new AppError("CONFLICT", "Payment gateway returned an unexpected order amount.");
  }

  return parsed.data;
}

/**
 * Fetches payments linked to `razorpayOrderId` for server-side 15-minute reconciliation.
 */
export async function fetchRazorpayOrderPayments(
  razorpayOrderId: string
): Promise<readonly RazorpayPaymentEntityDto[]> {
  const trimmedId = razorpayOrderId.trim();
  if (!trimmedId) {
    throw new AppError("VALIDATION_ERROR", "Razorpay order identifier is required.");
  }

  const { keyId, keySecret } = getRazorpayCredentials();

  let response: Response;
  try {
    response = await fetch(
      `${RAZORPAY_API_BASE}/orders/${encodeURIComponent(trimmedId)}/payments`,
      {
        method: "GET",
        headers: { Authorization: buildRazorpayBasicAuthHeader(keyId, keySecret) },
        signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
      }
    );
  } catch {
    throw new AppError("INTERNAL_ERROR", "Timed out polling Razorpay payment status.");
  }

  if (!response.ok) {
    throw new AppError(
      "INTERNAL_ERROR",
      `Failed to fetch Razorpay order payments (HTTP ${String(response.status)}).`
    );
  }

  const json: unknown = await response.json();
  const parsed = razorpayOrderPaymentsListSchema.safeParse(json);
  if (!parsed.success) {
    throw new AppError("INTERNAL_ERROR", "Malformed payment status list from Razorpay.");
  }

  return parsed.data.items;
}

/**
 * Fetches an authoritative individual payment entity directly from Razorpay (`GET /v1/payments/{id}`).
 */
export async function fetchRazorpayPaymentById(
  razorpayPaymentId: string
): Promise<RazorpayPaymentEntityDto> {
  const trimmedId = razorpayPaymentId.trim();
  if (!trimmedId) {
    throw new AppError("VALIDATION_ERROR", "Razorpay payment identifier is required.");
  }

  const { keyId, keySecret } = getRazorpayCredentials();

  let response: Response;
  try {
    response = await fetch(`${RAZORPAY_API_BASE}/payments/${encodeURIComponent(trimmedId)}`, {
      method: "GET",
      headers: { Authorization: buildRazorpayBasicAuthHeader(keyId, keySecret) },
      signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
    });
  } catch {
    throw new AppError("INTERNAL_ERROR", "Timed out checking payment status with Razorpay.");
  }

  if (response.status === 404) {
    throw new AppError("NOT_FOUND", "Payment record was not found at Razorpay.");
  }
  if (!response.ok) {
    throw new AppError(
      "INTERNAL_ERROR",
      `Failed to verify payment with Razorpay (HTTP ${String(response.status)}).`
    );
  }

  const json: unknown = await response.json();
  const parsed = razorpayPaymentEntitySchema.safeParse(json);
  if (!parsed.success) {
    throw new AppError("INTERNAL_ERROR", "Malformed payment entity received from Razorpay.");
  }

  return parsed.data;
}
