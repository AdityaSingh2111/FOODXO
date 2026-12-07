// src/app/api/cart/draft/route.ts
// Authenticated, origin-guarded, rate-limited persistent cart draft API surviving Google OAuth login redirects.
import { NextResponse } from "next/server";
import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { authorize } from "@/server/auth/authorize";
import {
  clearCallerCartDraft,
  getCallerCartDraft,
  saveCallerCartDraft,
} from "@/server/domains/orders/cart-drafts.service";
import { createServerTimer } from "@/server/observability/server-timing";
import { assertSameOriginRequest } from "@/server/security/origin-guard";
import { buildRateLimitHeaders, checkRateLimit } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";

const CART_RATE_LIMIT = 60;
const CART_RATE_WINDOW_SECONDS = 60;

function errorResponse(error: unknown, fallback: string): NextResponse {
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { error: error.issues[0]?.message ?? "Invalid cart draft payload." },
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

/** Returns the caller's persisted cart draft (or `{ draft: null }`) with zero caching. */
export async function GET(): Promise<NextResponse> {
  const timer = createServerTimer();
  try {
    const draft = await timer.measure("db", () => getCallerCartDraft());
    return timer.apply(
      NextResponse.json({ draft }, { status: 200, headers: { "Cache-Control": "no-store" } })
    );
  } catch (error: unknown) {
    return timer.apply(errorResponse(error, "Unable to read cart draft."));
  }
}

/** Saves or replaces the caller's persistent cart draft with CSRF origin check and rate limiting. */
export async function PUT(request: Request): Promise<NextResponse> {
  try {
    assertSameOriginRequest(request);
    const actor = await authorize();
    const rate = await checkRateLimit({
      key: `cart:draft:api:user:${actor.userId}`,
      limit: CART_RATE_LIMIT,
      windowSeconds: CART_RATE_WINDOW_SECONDS,
    });
    const rateHeaders = buildRateLimitHeaders(rate, CART_RATE_LIMIT);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many cart updates. Please wait a moment." },
        { status: 429, headers: { "Cache-Control": "no-store", ...rateHeaders } }
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const draft = await saveCallerCartDraft(body, undefined, actor);
    return NextResponse.json(
      { draft },
      { status: 200, headers: { "Cache-Control": "no-store", ...rateHeaders } }
    );
  } catch (error: unknown) {
    return errorResponse(error, "Unable to save cart draft.");
  }
}

/** Clears the caller's saved cart draft explicitly. */
export async function DELETE(request: Request): Promise<NextResponse> {
  try {
    assertSameOriginRequest(request);
    await clearCallerCartDraft();
    return NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    return errorResponse(error, "Unable to clear cart draft.");
  }
}
