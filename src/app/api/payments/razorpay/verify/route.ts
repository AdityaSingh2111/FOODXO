// src/app/api/payments/razorpay/verify/route.ts
// Authenticated, origin-guarded Razorpay Standard Checkout completion verification endpoint.
import { NextResponse } from "next/server";
import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { verifyCallerRazorpayPayment } from "@/server/domains/payments/razorpay-verify.service";
import { assertSameOriginRequest } from "@/server/security/origin-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function mapErrorStatus(error: AppError): number {
  if (typeof error.details?.httpStatus === "number") {
    return error.details.httpStatus;
  }
  switch (error.code) {
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "RATE_LIMITED":
      return 429;
    case "CONFLICT":
    case "INVALID_STATE_TRANSITION":
      return 409;
    default:
      return 400;
  }
}

/** Verifies Razorpay Checkout signature, settles captured order/subscription, and returns redirect URL. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    assertSameOriginRequest(request);
    const body: unknown = await request.json().catch(() => null);
    const result = await verifyCallerRazorpayPayment(body);

    return NextResponse.json(
      { ok: true, ...result },
      { status: result.pendingCapture ? 202 : 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { ok: false, error: error.issues[0]?.message ?? "Invalid verification payload." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (error instanceof AppError) {
      const retryAfter =
        error.code === "RATE_LIMITED" && typeof error.details?.retryAfterSeconds === "number"
          ? { "Retry-After": String(error.details.retryAfterSeconds) }
          : {};
      return NextResponse.json(
        { ok: false, error: error.message, code: error.code },
        {
          status: mapErrorStatus(error),
          headers: { "Cache-Control": "no-store", ...retryAfter },
        }
      );
    }

    return NextResponse.json(
      { ok: false, error: "Unable to verify payment right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
