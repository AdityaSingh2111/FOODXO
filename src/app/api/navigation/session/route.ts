// src/app/api/navigation/session/route.ts
// Lightweight private session-chrome hydration endpoint consumed exclusively by Static/ISR shells
// when the visitor browser holds a Supabase auth cookie (zero DB work for anonymous traffic).
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { hasSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { getOptionalNavigationSession } from "@/server/auth/session";
import { getOptionalCustomerActiveOrder } from "@/server/domains/orders/customer-order-tracker.service";
import { buildRateLimitHeaders, checkRateLimit } from "@/server/security/rate-limit";
import { extractClientIpFromHeaders } from "@/server/security/request-meta";

import type {
  NavigationSessionResponse,
  PublicShellAccountRole,
} from "@/lib/domain/public-shell.types";

export const dynamic = "force-dynamic";

const SIGNED_OUT_PAYLOAD: NavigationSessionResponse = {
  authenticated: false,
  userId: null,
  userName: null,
  userEmail: null,
  roles: [],
  activeOrder: null,
};

const SESSION_READ_LIMIT = 120;
const SESSION_WINDOW_SECONDS = 60;

/** Returns non-secret navigation identity and active order summary with strict `no-store` caching. */
export async function GET(request: Request): Promise<NextResponse<NavigationSessionResponse>> {
  const cookieStore = await cookies().catch(() => null);
  const hasAuthCookie = hasSupabaseAuthCookie(cookieStore?.getAll() ?? []);

  if (!hasAuthCookie) {
    return NextResponse.json(SIGNED_OUT_PAYLOAD, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const clientIp = extractClientIpFromHeaders(request.headers);
  const rl = await checkRateLimit({
    key: `nav-session:${clientIp}`,
    limit: SESSION_READ_LIMIT,
    windowSeconds: SESSION_WINDOW_SECONDS,
  });
  if (!rl.allowed) {
    return NextResponse.json(SIGNED_OUT_PAYLOAD, {
      status: 429,
      headers: {
        ...buildRateLimitHeaders(rl, SESSION_READ_LIMIT),
        "Cache-Control": "private, no-store",
      },
    });
  }

  try {
    const [session, activeOrder] = await Promise.all([
      getOptionalNavigationSession().catch(() => null),
      getOptionalCustomerActiveOrder().catch(() => null),
    ]);

    if (!session) {
      return NextResponse.json(SIGNED_OUT_PAYLOAD, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    return NextResponse.json(
      {
        authenticated: true,
        userId: session.userId,
        userName: session.fullName,
        userEmail: session.email,
        roles: session.roles.filter(
          (role): role is PublicShellAccountRole =>
            role === "customer" || role === "chef" || role === "admin"
        ),
        activeOrder,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json(SIGNED_OUT_PAYLOAD, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }
}
