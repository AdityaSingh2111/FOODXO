// src/app/api/notifications/push-subscription/route.ts
// Authenticated, origin-guarded, rate-limited browser Web Push subscription registration & removal API.
import { NextResponse } from "next/server";
import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { authorize } from "@/server/auth/authorize";
import {
  removeCallerPushSubscription,
  saveCallerPushSubscription,
} from "@/server/domains/notifications/push-dispatch.service";
import { assertSameOriginRequest } from "@/server/security/origin-guard";
import { buildRateLimitHeaders, checkRateLimit } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";

const PUSH_SUB_LIMIT = 20;
const PUSH_SUB_WINDOW_SECONDS = 300;

const httpsEndpointSchema = z
  .string()
  .trim()
  .min(16)
  .max(2048)
  .refine((val) => {
    try {
      return new URL(val).protocol === "https:";
    } catch {
      return false;
    }
  }, "Push subscription endpoint must use HTTPS.");

const subscribeBodySchema = z.object({
  endpoint: httpsEndpointSchema,
  keys: z.object({
    p256dh: z.string().trim().min(16).max(512),
    auth: z.string().trim().min(8).max(256),
  }),
});

const deleteBodySchema = z.object({
  endpoint: httpsEndpointSchema,
});

function handleError(error: unknown, fallback: string): NextResponse {
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { error: error.issues[0]?.message ?? "Invalid push subscription payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (error instanceof AppError) {
    const status =
      error.code === "UNAUTHORIZED"
        ? 401
        : error.code === "FORBIDDEN"
          ? 403
          : error.code === "RATE_LIMITED"
            ? 429
            : 400;
    return NextResponse.json(
      { error: error.message },
      { status, headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(
    { error: fallback },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}

/** Registers or refreshes the caller's Web Push subscription and enables `push_enabled`. */
export async function POST(request: Request) {
  try {
    assertSameOriginRequest(request);
    const actor = await authorize();

    const rate = await checkRateLimit({
      key: `push:sub:user:${actor.userId}`,
      limit: PUSH_SUB_LIMIT,
      windowSeconds: PUSH_SUB_WINDOW_SECONDS,
    });
    const rateHeaders = buildRateLimitHeaders(rate, PUSH_SUB_LIMIT);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many push device updates. Please wait a few minutes." },
        { status: 429, headers: { "Cache-Control": "no-store", ...rateHeaders } }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = subscribeBodySchema.parse(rawBody);
    await saveCallerPushSubscription({
      endpoint: parsed.endpoint,
      p256dh: parsed.keys.p256dh,
      auth: parsed.keys.auth,
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } }
    );
  } catch (error: unknown) {
    return handleError(error, "Unable to register push subscription.");
  }
}

/** Deactivates the caller's device push endpoint and disables `push_enabled` if zero remain. */
export async function DELETE(request: Request) {
  try {
    assertSameOriginRequest(request);
    const actor = await authorize();

    const rate = await checkRateLimit({
      key: `push:sub:user:${actor.userId}`,
      limit: PUSH_SUB_LIMIT,
      windowSeconds: PUSH_SUB_WINDOW_SECONDS,
    });
    const rateHeaders = buildRateLimitHeaders(rate, PUSH_SUB_LIMIT);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many push device updates. Please wait a few minutes." },
        { status: 429, headers: { "Cache-Control": "no-store", ...rateHeaders } }
      );
    }

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = deleteBodySchema.parse(rawBody);
    const result = await removeCallerPushSubscription(parsed.endpoint);

    return NextResponse.json(
      { ok: true, remainingDevices: result.remainingDevices },
      { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } }
    );
  } catch (error: unknown) {
    return handleError(error, "Unable to remove push subscription.");
  }
}
