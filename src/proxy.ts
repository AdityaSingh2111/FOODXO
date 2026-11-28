// src/proxy.ts
// Next.js 16 request proxy refreshing Supabase SSR authentication cookies across dynamic routes.
// Excludes static assets, images, robots.txt, and sitemap.xml without running DB queries.
import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";

import { getClientEnv } from "@/config/env.client";

import type { NextRequest } from "next/server";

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
 * Refreshes Supabase SSR auth session cookies on each matched request while preserving
 * incoming request cookies and forwarding updated response cookies downstream.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({
    request,
  });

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

  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
