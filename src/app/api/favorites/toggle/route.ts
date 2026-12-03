// src/app/api/favorites/toggle/route.ts
// Authenticated, origin-guarded favorite-kitchen toggle API endpoint with no-store headers.
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { routes } from "@/config/routes";
import { toggleFavoriteKitchen } from "@/server/domains/engagement/favorites.service";
import { toApiErrorResponse } from "@/server/security/api-error-response";
import { assertSameOriginRequest } from "@/server/security/origin-guard";

export const dynamic = "force-dynamic";

/** Toggles saved favorite state for the caller's kitchen ID. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    assertSameOriginRequest(request);
    const body: unknown = await request.json().catch(() => null);
    const result = await toggleFavoriteKitchen(body);
    revalidatePath(routes.public.kitchens);
    revalidatePath(routes.public.home);
    return NextResponse.json(result, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    return toApiErrorResponse(error, "Unable to update saved kitchen.");
  }
}
