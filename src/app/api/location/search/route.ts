// src/app/api/location/search/route.ts
// Rate-limited, Zod-validated forward-geocoding proxy returning cached area/PIN suggestions.
import { NextResponse } from "next/server";

import { locationSearchQuerySchema } from "@/lib/validation/location.schema";
import { searchLocationsByQuery } from "@/server/domains/location/geocoding.service";
import { buildRateLimitHeaders, checkRateLimit } from "@/server/security/rate-limit";
import { extractClientIpFromHeaders } from "@/server/security/request-meta";

import type { NextRequest } from "next/server";

const LOCATION_SEARCH_LIMIT = 30;
const LOCATION_WINDOW_SECONDS = 60;

/** Handles `GET /api/location/search?q=<query>` with Upstash IP rate limiting. */
export async function GET(request: NextRequest) {
  const clientIp = extractClientIpFromHeaders(request.headers);
  const rate = await checkRateLimit({
    key: `loc:search:${clientIp}`,
    limit: LOCATION_SEARCH_LIMIT,
    windowSeconds: LOCATION_WINDOW_SECONDS,
  });
  const rateHeaders = buildRateLimitHeaders(rate, LOCATION_SEARCH_LIMIT);

  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many location search requests. Please wait a moment and try again." },
      { status: 429, headers: rateHeaders }
    );
  }

  const { searchParams } = request.nextUrl;
  const parsed = locationSearchQuerySchema.safeParse({
    q: searchParams.get("q") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid search query." },
      { status: 400, headers: rateHeaders }
    );
  }

  const results = await searchLocationsByQuery(parsed.data.q);
  return NextResponse.json(
    { results },
    {
      headers: {
        "Cache-Control": "public, max-age=300",
        ...rateHeaders,
      },
    }
  );
}
