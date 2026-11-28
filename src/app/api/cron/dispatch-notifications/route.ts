// src/app/api/cron/dispatch-notifications/route.ts
// Protected cron endpoint that claims pending outbox notifications and dispatches email/Telegram.
import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";
import { dispatchPendingNotifications } from "@/server/adapters/notifications/dispatcher";
import { verifyCronAuthorization } from "@/server/auth/cron";

export const dynamic = "force-dynamic";

async function handleDispatchNotificationsCron(request: Request): Promise<NextResponse> {
  try {
    verifyCronAuthorization(request);
    const summary = await dispatchPendingNotifications();

    return NextResponse.json(
      {
        ok: true,
        ...summary,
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
 * Dispatches pending notification outbox rows via Vercel Cron (`GET`).
 */
export async function GET(request: Request): Promise<NextResponse> {
  return handleDispatchNotificationsCron(request);
}

/**
 * Dispatches pending notification outbox rows via manual or scheduler invocation (`POST`).
 */
export async function POST(request: Request): Promise<NextResponse> {
  return handleDispatchNotificationsCron(request);
}
