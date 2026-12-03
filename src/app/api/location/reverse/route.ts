// src/app/api/location/reverse/route.ts
// Rate-limited, Zod-validated reverse-geocoding proxy with cached area labels and graceful fallback.
import { NextResponse } from "next/server";

import { reverseGeocodeQuerySchema } from "@/lib/validation/location.schema";
import { reverseGeocodeCoordinates } from "@/server/domains/location/geocoding.service";
import { buildRateLimitHeaders, checkRateLimit } from "@/server/security/rate-limit";
import { extractClientIpFromHeaders } from "@/server/security/request-meta";

import type { NextRequest } from "next/server";

const LOCATION_REVERSE_LIMIT = 30;
const LOCATION_WINDOW_SECONDS = 60;

/** Handles `GET /api/location/reverse?lat=<num>&lng=<num>` with Upstash IP rate limiting. */
export async function GET(request: NextRequest) {
  const clientIp = extractClientIpFromHeaders(request.headers);
  const rate = await checkRateLimit({
    key: `loc:reverse:${clientIp}`,
    limit: LOCATION_REVERSE_LIMIT,
    windowSeconds: LOCATION_WINDOW_SECONDS,
  });
  const rateHeaders = buildRateLimitHeaders(rate, LOCATION_REVERSE_LIMIT);

  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many location lookups. Please wait a moment and try again." },
      { status: 429, headers: rateHeaders }
    );
  }

  const { searchParams } = request.nextUrl;
  const parsed = reverseGeocodeQuerySchema.safeParse({
    lat: searchParams.get("lat"),
    lng: searchParams.get("lng"),
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid latitude or longitude query parameters." },
      { status: 400, headers: rateHeaders }
    );
  }

  const result = await reverseGeocodeCoordinates(parsed.data.lat, parsed.data.lng);
  return NextResponse.json(result, {
    headers: {
      "Cache-Control": "public, max-age=300",
      ...rateHeaders,
    },
  });
}
