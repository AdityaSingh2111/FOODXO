// src/app/api/promos/preview/route.ts
// Authenticated, origin-guarded server promo validation & discount calculator endpoint.
import { NextResponse } from "next/server";

import { previewPromoCode } from "@/server/domains/payments/promos.service";
import { toApiErrorResponse } from "@/server/security/api-error-response";
import { assertSameOriginRequest } from "@/server/security/origin-guard";

export const dynamic = "force-dynamic";

/** Validates promo eligibility server-side and returns exact INR paise savings. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    assertSameOriginRequest(request);
    const body: unknown = await request.json().catch(() => null);
    const preview = await previewPromoCode(body);
    return NextResponse.json(preview, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    return toApiErrorResponse(error, "Unable to validate promo code.");
  }
}
