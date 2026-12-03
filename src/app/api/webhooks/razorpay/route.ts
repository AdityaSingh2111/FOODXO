// src/app/api/webhooks/razorpay/route.ts
// Server-to-server raw-body HMAC-SHA256 webhook receiver for Razorpay captures & refunds.
import { NextResponse } from "next/server";

import { handleRazorpayWebhook } from "@/server/domains/payments/razorpay-webhook.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Receives signed Razorpay webhook events using unparsed raw body bytes (`POST`). */
export async function POST(request: Request): Promise<NextResponse> {
  const rawBody = await request.text();
  const signatureHeader = request.headers.get("x-razorpay-signature");
  const eventIdHeader = request.headers.get("x-razorpay-event-id");

  const result = await handleRazorpayWebhook({
    rawBody,
    signatureHeader,
    eventIdHeader,
  });

  return NextResponse.json(result.body, {
    status: result.statusCode,
    headers: { "Cache-Control": "no-store" },
  });
}

