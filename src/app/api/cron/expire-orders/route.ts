// src/app/api/cron/expire-orders/route.ts
// Protected cron endpoint (POST Worker Cron / GET Vercel Cron) expiring overdue awaiting_payment orders.
import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";
import { expireUnpaidOrders } from "@/server/domains/orders/orders.service";
import { expireDueWalletPromoCredits } from "@/server/domains/payments/wallet.service";
import { assertCronAuthorized } from "@/server/security/cron-auth";

export const dynamic = "force-dynamic";

async function handleExpireOrdersCron(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  try {
    assertCronAuthorized(request);
    const [result, walletExpiry] = await Promise.all([
      expireUnpaidOrders(),
      expireDueWalletPromoCredits(100).catch(() => ({ expiredCount: 0, expiredPaise: 0 })),
    ]);

    return NextResponse.json(
      {
        ok: true,
        processed: result.expired_count,
        expiredCount: result.expired_count,
        expiredOrderIds: result.expired_order_ids,
        expiredWalletCreditsCount: walletExpiry.expiredCount,
        expiredWalletCreditsPaise: walletExpiry.expiredPaise,
        durationMs: Math.max(0, Date.now() - startedAt),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      const status = error.details?.unconfigured === true ? 503 : 401;
      return NextResponse.json(
        { ok: false, error: "Unauthorized." },
        { status, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { ok: false, error: "Internal server error." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

/** Triggers scheduled unpaid-order expiry (`GET`). */
export async function GET(request: Request): Promise<NextResponse> {
  return handleExpireOrdersCron(request);
}

/** Triggers scheduled unpaid-order expiry via Cloudflare Worker Cron (`POST`). */
export async function POST(request: Request): Promise<NextResponse> {
  return handleExpireOrdersCron(request);
}
