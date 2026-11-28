// src/app/api/cron/expire-orders/route.ts
// Protected cron endpoint that expires overdue awaiting_payment orders and releases stock.
import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";
import { verifyCronAuthorization } from "@/server/auth/cron";
import { expireUnpaidOrders } from "@/server/domains/orders/orders.service";

export const dynamic = "force-dynamic";

async function handleExpireOrdersCron(request: Request): Promise<NextResponse> {
  try {
    verifyCronAuthorization(request);
    const result = await expireUnpaidOrders();

    return NextResponse.json(
      {
        ok: true,
        expiredCount: result.expired_count,
        expiredOrderIds: result.expired_order_ids,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }

    return NextResponse.json({ ok: false, error: "Internal server error." }, { status: 500 });
  }
}

/**
 * Triggers scheduled unpaid-order expiry via Vercel Cron (`GET`).
 */
export async function GET(request: Request): Promise<NextResponse> {
  return handleExpireOrdersCron(request);
}

/**
 * Triggers scheduled unpaid-order expiry via manual or scheduler webhook invocation (`POST`).
 */
export async function POST(request: Request): Promise<NextResponse> {
  return handleExpireOrdersCron(request);
}
