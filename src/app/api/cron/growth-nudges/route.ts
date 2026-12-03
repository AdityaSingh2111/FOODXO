// src/app/api/cron/growth-nudges/route.ts
// Protected cron endpoint dispatching deduplicated IST cutoff & weekly reorder nudges strictly to opted-in users.
import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";
import { runOptInGrowthNudges } from "@/server/domains/notifications/growth-nudges.service";
import { assertCronAuthorized } from "@/server/security/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGrowthNudgesCron(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  try {
    assertCronAuthorized(request);
    const summary = await runOptInGrowthNudges();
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

/** Runs IST opt-in growth nudges (`GET`). */
export async function GET(request: Request): Promise<NextResponse> {
  return handleGrowthNudgesCron(request);
}

/** Runs IST opt-in growth nudges via Cloudflare Worker Cron (`POST`). */
export async function POST(request: Request): Promise<NextResponse> {
  return handleGrowthNudgesCron(request);
}
