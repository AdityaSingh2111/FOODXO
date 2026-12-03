// src/app/api/orders/[id]/reorder/route.ts
// Authenticated, origin-guarded live stock & chef-vacation verification API for 1-tap reorder.
import { NextResponse } from "next/server";

import { buildVerifiedReorderCart } from "@/server/domains/orders/reorder.service";
import { toApiErrorResponse } from "@/server/security/api-error-response";
import { assertSameOriginRequest } from "@/server/security/origin-guard";

export const dynamic = "force-dynamic";

/** Verifies live stock, active schedule cutoffs, and chef vacations to build a verified reorder bag. */
export async function POST(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string }> }
): Promise<NextResponse> {
  try {
    assertSameOriginRequest(request);
    const { id } = await context.params;
    const result = await buildVerifiedReorderCart(id);
    return NextResponse.json(result, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    return toApiErrorResponse(error, "Unable to prepare reorder from this past order.");
  }
}
