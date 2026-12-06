// src/proxy.ts
// Next.js 16 request proxy refreshing Supabase SSR auth cookies on matched routes while short-circuiting anonymous public requests.
import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";

import { getClientEnv } from "@/config/env.client";
import {
  hasSupabaseAuthCookie,
  isEligiblePublicProxyRoute,
  isSupabaseAuthCookieName,
} from "@/lib/auth/supabase-cookies";

import type { NextRequest } from "next/server";

function isTransientAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const status = "status" in error && typeof error.status === "number" ? error.status : undefined;
  if (status !== undefined && status >= 500) {
    return true;
  }
  const name = "name" in error && typeof error.name === "string" ? error.name : "";
  const message = "message" in error && typeof error.message === "string" ? error.message : "";
  return (
    name === "AuthRetryableFetchError" ||
    /failed to fetch|networkerror|network request failed|timed? ?out|econnrefused/i.test(message)
  );
}

function clearStaleSupabaseAuthCookies(request: NextRequest, response: NextResponse): void {
  for (const cookie of request.cookies.getAll()) {
    if (!isSupabaseAuthCookieName(cookie.name)) continue;
    request.cookies.delete(cookie.name);
    response.cookies.set(cookie.name, "", { path: "/", maxAge: 0 });
  }
}

interface EmptyProxySchema {
  Tables: Record<string, never>;
  Views: Record<string, never>;
  Functions: Record<string, never>;
  Enums: Record<string, never>;
  CompositeTypes: Record<string, never>;
}

interface ProxySupabaseDatabase {
  public: EmptyProxySchema;
}

/**
 * Refreshes Supabase SSR auth session cookies on authenticated or protected routes while
 * skipping unnecessary Auth network calls for anonymous visitors on eligible public routes.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({
    request,
  });

  if (
    isEligiblePublicProxyRoute(request.nextUrl.pathname) &&
    !hasSupabaseAuthCookie(request.cookies.getAll())
  ) {
    return response;
  }

  const env = getClientEnv();
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return response;
  }

  const supabase = createServerClient<ProxySupabaseDatabase>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        response = NextResponse.next({
          request,
        });

        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const { data, error } = await supabase.auth.getUser();
  if (
    hasSupabaseAuthCookie(request.cookies.getAll()) &&
    !data?.user &&
    !isTransientAuthError(error)
  ) {
    clearStaleSupabaseAuthCookies(request, response);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
