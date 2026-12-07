// src/app/api/notifications/unread/route.ts
// Authenticated, rate-limited unread notification inbox (GET) and same-origin read-state mutation (PATCH).
import { NextResponse } from "next/server";
import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { uuidSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  getAuthorizedNotificationInbox,
  markAllAuthorizedNotificationsRead,
  markAuthorizedNotificationRead,
} from "@/server/domains/notifications/notification-bus.service";
import { createServerTimer } from "@/server/observability/server-timing";
import { assertSameOriginRequest } from "@/server/security/origin-guard";
import { buildRateLimitHeaders, checkRateLimit } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";

const UNREAD_POLL_LIMIT = 60;
const UNREAD_POLL_WINDOW_SECONDS = 60;

const markReadPatchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mark_read"), notificationId: uuidSchema }),
  z.object({ action: z.literal("mark_all_read") }),
]);

function handleApiError(error: unknown, fallbackMessage: string): NextResponse {
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { error: "Invalid notification payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (error instanceof AppError) {
    const status =
      error.code === "UNAUTHORIZED"
        ? 401
        : error.code === "FORBIDDEN"
          ? 403
          : error.code === "NOT_FOUND"
            ? 404
            : 400;
    return NextResponse.json(
      { error: error.message },
      { status, headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(
    { error: fallbackMessage },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}

/** Returns current user's unread count and latest notifications with strict `no-store` caching. */
export async function GET() {
  const timer = createServerTimer();
  try {
    const actor = await timer.measure("auth", () => authorize());

    const rate = await timer.measure("cache", () =>
      checkRateLimit({
        key: `notifications:unread:user:${actor.userId}`,
        limit: UNREAD_POLL_LIMIT,
        windowSeconds: UNREAD_POLL_WINDOW_SECONDS,
      })
    );
    const rateHeaders = buildRateLimitHeaders(rate, UNREAD_POLL_LIMIT);

    if (!rate.allowed) {
      return timer.apply(
        NextResponse.json(
          { error: "Too many notification refresh requests. Please pause briefly." },
          { status: 429, headers: { "Cache-Control": "no-store", ...rateHeaders } }
        )
      );
    }

    const summary = await timer.measure("db", () =>
      getAuthorizedNotificationInbox({ limit: 15 }, undefined, actor)
    );
    return timer.apply(
      NextResponse.json(summary, {
        status: 200,
        headers: { "Cache-Control": "no-store", ...rateHeaders },
      })
    );
  } catch (error: unknown) {
    return timer.apply(handleApiError(error, "Unable to load notifications."));
  }
}

/** Marks one or all owned notifications read from NotificationBell with same-origin + auth enforcement. */
export async function PATCH(request: Request) {
  try {
    assertSameOriginRequest(request);
    const actor = await authorize();

    const rate = await checkRateLimit({
      key: `notifications:mutate:user:${actor.userId}`,
      limit: UNREAD_POLL_LIMIT,
      windowSeconds: UNREAD_POLL_WINDOW_SECONDS,
    });
    const rateHeaders = buildRateLimitHeaders(rate, UNREAD_POLL_LIMIT);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many notification updates. Please pause briefly." },
        { status: 429, headers: { "Cache-Control": "no-store", ...rateHeaders } }
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const parsed = markReadPatchSchema.parse(body);

    if (parsed.action === "mark_read") {
      const updated = await markAuthorizedNotificationRead(parsed.notificationId, undefined, actor);
      return NextResponse.json(
        { ok: true, notification: updated },
        { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } }
      );
    }

    const updatedCount = await markAllAuthorizedNotificationsRead(undefined, actor);
    return NextResponse.json(
      { ok: true, updatedCount },
      { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } }
    );
  } catch (error: unknown) {
    return handleApiError(error, "Unable to update notification state.");
  }
}
