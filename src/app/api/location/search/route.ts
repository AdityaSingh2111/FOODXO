// src/app/api/location/search/route.ts
// Zod-validated forward-geocoding proxy returning cached area/PIN suggestions.
import { NextResponse } from "next/server";

import { locationSearchQuerySchema } from "@/lib/validation/location.schema";
import { searchLocationsByQuery } from "@/server/domains/location/geocoding.service";

import type { NextRequest } from "next/server";

/**
 * Handles `GET /api/location/search?q=<query>`.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const parsed = locationSearchQuerySchema.safeParse({
    q: searchParams.get("q") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid search query." },
      { status: 400 }
    );
  }

  const results = await searchLocationsByQuery(parsed.data.q);
  return NextResponse.json(
    { results },
    {
      headers: { "Cache-Control": "public, max-age=300" },
    }
  );
}
