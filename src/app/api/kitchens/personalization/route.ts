// src/app/api/kitchens/personalization/route.ts
// Signed-in storefront personalization endpoint hydrating favorite state, chef-reply flag, and addresses.
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { hasSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { uuidSchema } from "@/lib/validation";
import { getOptionalSessionUser } from "@/server/auth/session";
import { listOptionalUserFavoriteKitchenIds } from "@/server/domains/engagement/favorites.service";
import { listCurrentUserAddresses } from "@/server/domains/identity/identity.service";
import { getApprovedKitchenById } from "@/server/domains/kitchens/kitchens.service";
import { buildRateLimitHeaders, checkRateLimit } from "@/server/security/rate-limit";
import { extractClientIpFromHeaders } from "@/server/security/request-meta";

import type { StorefrontPersonalizationPayload } from "@/lib/domain/public-shell.types";

export const dynamic = "force-dynamic";

const EMPTY_PAYLOAD: StorefrontPersonalizationPayload = {
  isAuthenticated: false,
  favoriteKitchenIds: [],
  canChefReply: false,
  customerAddresses: [],
};

const READ_LIMIT = 120;
const READ_WINDOW_SECONDS = 60;

/** Returns strictly caller-scoped favorite, ownership, and address state with `no-store`. */
export async function GET(
  request: Request
): Promise<NextResponse<StorefrontPersonalizationPayload>> {
  const url = new URL(request.url);
  const parsedKitchenId = uuidSchema.safeParse(url.searchParams.get("kitchenId"));
  if (!parsedKitchenId.success) {
    return NextResponse.json(EMPTY_PAYLOAD, {
      status: 400,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const cookieStore = await cookies().catch(() => null);
  if (!hasSupabaseAuthCookie(cookieStore?.getAll() ?? [])) {
    return NextResponse.json(EMPTY_PAYLOAD, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const clientIp = extractClientIpFromHeaders(request.headers);
  const rl = await checkRateLimit({
    key: `kitchen-personalization:${clientIp}`,
    limit: READ_LIMIT,
    windowSeconds: READ_WINDOW_SECONDS,
  });
  if (!rl.allowed) {
    return NextResponse.json(EMPTY_PAYLOAD, {
      status: 429,
      headers: {
        ...buildRateLimitHeaders(rl, READ_LIMIT),
        "Cache-Control": "private, no-store",
      },
    });
  }

  try {
    const kitchenId = parsedKitchenId.data;
    const [sessionUser, favoriteIds, addressesCandidate, kitchen] = await Promise.all([
      getOptionalSessionUser().catch(() => null),
      listOptionalUserFavoriteKitchenIds().catch((): string[] => []),
      listCurrentUserAddresses().catch(() => []),
      getApprovedKitchenById(kitchenId).catch(() => null),
    ]);

    if (!sessionUser) {
      return NextResponse.json(EMPTY_PAYLOAD, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    const canChefReply = Boolean(kitchen && kitchen.owner_profile_id === sessionUser.userId);

    return NextResponse.json(
      {
        isAuthenticated: true,
        favoriteKitchenIds: favoriteIds.includes(kitchenId) ? [kitchenId] : [],
        canChefReply,
        customerAddresses: addressesCandidate.map((addr) => ({
          id: addr.id,
          localityId: addr.locality_id,
          label: addr.label,
          line1: addr.line1,
          pincode: addr.pincode,
          isDefault: addr.is_default,
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json(EMPTY_PAYLOAD, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }
}
