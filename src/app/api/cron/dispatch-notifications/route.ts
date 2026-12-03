// src/app/api/cron/dispatch-notifications/route.ts
// Protected cron endpoint (POST Worker Cron / GET Vercel Cron) dispatching pending outbox notifications.
import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";
import { dispatchPendingNotifications } from "@/server/adapters/notifications/dispatcher";
import { assertCronAuthorized } from "@/server/security/cron-auth";

export const dynamic = "force-dynamic";

async function handleDispatchNotificationsCron(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  try {
    assertCronAuthorized(request);
    const summary = await dispatchPendingNotifications();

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

/** Dispatches pending notification outbox rows (`GET`). */
export async function GET(request: Request): Promise<NextResponse> {
  return handleDispatchNotificationsCron(request);
}

/** Dispatches pending notification outbox rows via Cloudflare Worker Cron (`POST`). */
export async function POST(request: Request): Promise<NextResponse> {
  return handleDispatchNotificationsCron(request);
}
