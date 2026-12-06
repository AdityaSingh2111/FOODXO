// src/app/api/cron/reconcile-payments/route.ts
// Protected 15-minute cron route reconciling pending Razorpay payments via Orders API.
import { NextResponse } from "next/server";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { dispatchPendingNotifications } from "@/server/adapters/notifications/dispatcher";
import { tryDispatchAdminAlert } from "@/server/domains/notifications/notification-bus.service";
import { reconcileStaleRazorpayPayments } from "@/server/domains/payments/payment-reconciler.service";
import { assertCronAuthorized } from "@/server/security/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleReconcileCron(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  try {
    assertCronAuthorized(request);
    const summary = await reconcileStaleRazorpayPayments();
    if (summary.reconciled > 0 || summary.failed > 0) {
      try {
        const hourBucket = new Date().toISOString().slice(0, 13);
        await tryDispatchAdminAlert({
          category: "payment",
          severity: summary.failed > 0 ? "critical" : "action_required",
          title:
            summary.failed > 0
              ? `Razorpay reconciler errors (${String(summary.failed)})`
              : `Razorpay reconciler recovered ${String(summary.reconciled)} payment(s)`,
          body: `Checked ${String(summary.checked)} stale payment(s): ${String(summary.reconciled)} reconciled via API fallback, ${String(summary.failed)} failed. Check webhook delivery health.`,
          actionUrl: routes.admin.payments,
          dedupeKey: `rzp-reconcile:${hourBucket}:${summary.failed > 0 ? "err" : "rec"}`,
        });
      } catch {
        // Non-blocking: alerting failure must never fail payment reconciliation cron.
      }
    }
    if (summary.reconciled > 0) {
      await dispatchPendingNotifications(25).catch(() => undefined);
    }

    return NextResponse.json(
      {
        ok: true,
        ...summary,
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

/** Triggers 15-minute Razorpay payment reconciliation (`GET`). */
export async function GET(request: Request): Promise<NextResponse> {
  return handleReconcileCron(request);
}

/** Triggers 15-minute Razorpay payment reconciliation via Cloudflare Worker Cron (`POST`). */
export async function POST(request: Request): Promise<NextResponse> {
  return handleReconcileCron(request);
}
