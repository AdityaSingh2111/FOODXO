// src/app/api/health/route.ts
// Lightweight unauthenticated liveness endpoint exposing only status and server timestamp.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Returns a minimal `200 OK` JSON health probe with caching disabled.
 */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      status: "ok",
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
