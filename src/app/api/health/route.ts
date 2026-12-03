// src/app/api/health/route.ts
// Lightweight runtime observability probe checking live Postgres connectivity without leaking internals.
import { NextResponse } from "next/server";

import { probePostgresHealth } from "@/server/domains/operations/operations.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Returns non-leaking `200` healthy or `503` degraded JSON based on bounded Postgres probe.
 */
export async function GET(): Promise<NextResponse> {
  const timestamp = new Date().toISOString();
  const databaseOk = await probePostgresHealth(3_000);

  if (!databaseOk) {
    return NextResponse.json(
      {
        ok: false,
        status: "degraded",
        checks: { database: "unreachable" },
        timestamp,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      status: "healthy",
      checks: { database: "ok" },
      timestamp,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}
