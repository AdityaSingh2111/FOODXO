// src/server/integrations/payments/razorpay-refund.adapter.ts
// Zero-dependency HTTPS adapter for Razorpay Refunds API (POST /v1/payments/:id/refund).
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { getRazorpayCredentials } from "@/server/integrations/payments/razorpay.adapter";
import { buildRazorpayBasicAuthHeader } from "@/server/integrations/payments/razorpay.crypto";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";
const RAZORPAY_REFUND_TIMEOUT_MS = 10_000;

const razorpayRefundResponseSchema = z.object({
  id: z.string().min(4),
  payment_id: z.string().optional(),
  amount: z.number().int().positive(),
  currency: z.string().min(3),
  status: z.string().min(2),
  receipt: z.string().nullable().optional(),
});

const razorpayErrorEnvelopeSchema = z.object({
  error: z
    .object({
      code: z.string().optional(),
      description: z.string().optional(),
    })
    .optional(),
});

export interface CreateRazorpayRefundInput {
  readonly razorpayPaymentId: string;
  readonly amountPaise: number;
  readonly speed?: "normal" | "optimum" | undefined;
  readonly receipt?: string | undefined;
  readonly notes?: Readonly<Record<string, string>> | undefined;
}

export interface RazorpayRefundDto {
  readonly id: string;
  readonly payment_id?: string | undefined;
  readonly amount: number;
  readonly currency: string;
  readonly status: "processed" | "pending" | "failed";
  readonly receipt?: string | null | undefined;
}

function normalizeRefundStatus(rawStatus: string): RazorpayRefundDto["status"] {
  const lower = rawStatus.trim().toLowerCase();
  if (lower === "processed") return "processed";
  if (lower === "failed") return "failed";
  return "pending";
}

async function extractGatewayErrorMessage(response: Response): Promise<string> {
  try {
    const raw: unknown = await response.json();
    const parsed = razorpayErrorEnvelopeSchema.safeParse(raw);
    const desc = parsed.success ? parsed.data.error?.description?.trim() : undefined;
    if (desc) return desc.slice(0, 220);
  } catch {
    // Fallback cleanly when gateway response body is non-JSON.
  }
  return `Razorpay rejected refund request (HTTP ${String(response.status)}).`;
}

/**
 * Initiates an instant or normal-speed refund via Razorpay `/v1/payments/:id/refund` in integer paise.
 * Classifies timeouts, `429`, and `5xx` errors with `{ transient: true }` details for safe admin retries.
 */
export async function createRazorpayRefund(
  input: CreateRazorpayRefundInput
): Promise<RazorpayRefundDto> {
  const paymentId = input.razorpayPaymentId.trim();
  if (paymentId.length < 4) {
    throw new AppError("VALIDATION_ERROR", "Razorpay payment ID is required to issue a refund.");
  }
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new AppError("VALIDATION_ERROR", "Refund amount must be positive integer paise.");
  }

  const { keyId, keySecret } = getRazorpayCredentials();

  let response: Response;
  try {
    response = await fetch(
      `${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: buildRazorpayBasicAuthHeader(keyId, keySecret),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: input.amountPaise,
          speed: input.speed ?? "normal",
          ...(input.receipt ? { receipt: input.receipt.trim().slice(0, 40) } : {}),
          ...(input.notes ? { notes: input.notes } : {}),
        }),
        signal: AbortSignal.timeout(RAZORPAY_REFUND_TIMEOUT_MS),
      }
    );
  } catch (error: unknown) {
    const isAbort = error instanceof Error && error.name === "TimeoutError";
    throw new AppError(
      "INTERNAL_ERROR",
      isAbort
        ? "Razorpay refund request timed out. Safe to retry or await webhook reconciliation."
        : "Unable to reach Razorpay refund gateway right now.",
      { transient: true }
    );
  }

  if (!response.ok) {
    const isTransient = response.status === 429 || response.status >= 500;
    const msg = await extractGatewayErrorMessage(response);
    throw new AppError(isTransient ? "INTERNAL_ERROR" : "CONFLICT", msg, {
      transient: isTransient,
      httpStatus: response.status,
    });
  }

  const json: unknown = await response.json();
  const parsed = razorpayRefundResponseSchema.safeParse(json);
  if (!parsed.success || parsed.data.currency.toUpperCase() !== "INR") {
    throw new AppError("INTERNAL_ERROR", "Malformed refund response received from Razorpay.");
  }
  if (parsed.data.amount !== input.amountPaise) {
    throw new AppError("CONFLICT", "Razorpay returned an unexpected refund amount.");
  }

  return {
    id: parsed.data.id,
    payment_id: parsed.data.payment_id,
    amount: parsed.data.amount,
    currency: parsed.data.currency,
    status: normalizeRefundStatus(parsed.data.status),
    receipt: parsed.data.receipt,
  };
}
