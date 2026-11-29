// src/app/api/location/reverse/route.ts
// Zod-validated reverse-geocoding proxy returning cached area labels with graceful fallback.
import { NextResponse } from "next/server";

import { reverseGeocodeQuerySchema } from "@/lib/validation/location.schema";
import { reverseGeocodeCoordinates } from "@/server/domains/location/geocoding.service";

import type { NextRequest } from "next/server";

/**
 * Handles `GET /api/location/reverse?lat=<num>&lng=<num>`.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const parsed = reverseGeocodeQuerySchema.safeParse({
    lat: searchParams.get("lat"),
    lng: searchParams.get("lng"),
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid latitude or longitude query parameters." },
      { status: 400 }
    );
  }

  const result = await reverseGeocodeCoordinates(parsed.data.lat, parsed.data.lng);
  return NextResponse.json(result, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
