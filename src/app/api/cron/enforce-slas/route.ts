// src/app/api/cron/enforce-slas/route.ts
// Protected cron endpoint enforcing 10m Chef acceptance escalation and 15m auto-cancel + refund.
import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";
import { runOpsAlertsAndDigestCron } from "@/server/domains/operations/ops-alerts-cron.service";
import { enforceChefOrderSlas } from "@/server/domains/operations/sla-enforcer.service";
import { assertCronAuthorized } from "@/server/security/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleEnforceSlasCron(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  try {
    assertCronAuthorized(request);
    const [summary] = await Promise.all([
      enforceChefOrderSlas(),
      runOpsAlertsAndDigestCron().catch(() => undefined),
    ]);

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

/** Triggers Chef SLA escalation and auto-cancellation enforcement (`GET`). */
export async function GET(request: Request): Promise<NextResponse> {
  return handleEnforceSlasCron(request);
}

/** Triggers Chef SLA escalation and auto-cancellation enforcement via Worker Cron (`POST`). */
export async function POST(request: Request): Promise<NextResponse> {
  return handleEnforceSlasCron(request);
}
