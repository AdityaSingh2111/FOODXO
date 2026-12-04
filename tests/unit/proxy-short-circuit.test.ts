// tests/unit/proxy-short-circuit.test.ts
// Verifies anonymous short-circuiting on public routes and strict auth preservation on protected paths.

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createServerClientMock, getUserMock } = vi.hoisted(() => ({
  getUserMock: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
  createServerClientMock: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

vi.mock("@/config/env.client", () => ({
  getClientEnv: () => ({
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  }),
}));

import { hasSupabaseAuthCookie, isEligiblePublicProxyRoute } from "@/lib/auth/supabase-cookies";
import { proxy } from "@/proxy";

function buildRequest(
  pathname: string,
  cookies: readonly { readonly name: string; readonly value: string }[] = []
): NextRequest {
  const req = new NextRequest(`https://example.com${pathname}`);
  for (const cookie of cookies) {
    req.cookies.set(cookie.name, cookie.value);
  }
  return req;
}

describe("Pillar 1 Proxy Anonymous Short-Circuit & Route Guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createServerClientMock.mockReturnValue({
      auth: { getUser: getUserMock },
    });
  });

  it("matches public allowlist vs protected routes accurately", () => {
    for (const path of [
      "/",
      "/kitchens",
      "/kitchens/annapurna-rasoi",
      "/localities/delhi/dwarka",
      "/tiffins/dwarka",
      "/partner",
      "/support",
      "/terms",
      "/privacy-policy",
      "/refund-policy",
      "/food-safety",
    ]) {
      expect(isEligiblePublicProxyRoute(path)).toBe(true);
    }

    for (const protectedPath of [
      "/admin",
      "/admin/orders",
      "/chef",
      "/chef/menu",
      "/account",
      "/orders",
      "/orders/123",
      "/subscriptions",
      "/addresses",
      "/notifications",
      "/settings",
      "/checkout",
      "/partner/apply",
      "/auth/login",
      "/auth/callback",
      "/api/cart/draft",
    ]) {
      expect(isEligiblePublicProxyRoute(protectedPath)).toBe(false);
    }
  });

  it("detects standard, chunked, legacy, and custom-prefixed Supabase auth cookies without reading values", () => {
    expect(hasSupabaseAuthCookie([{ name: "veg_mode" }])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "sb-proj-auth-token" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "sb-proj-auth-token.0" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "sb-custom-prefix-auth-token.2" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "sb-access-token" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "sb-refresh-token" }])).toBe(true);
    expect(hasSupabaseAuthCookie([{ name: "custom-app-session.0" }], ["custom-app-session"])).toBe(
      true
    );
  });

  it("skips createServerClient and auth.getUser for anonymous requests on eligible public routes", async () => {
    const logSpy = vi.spyOn(console, "log");
    for (const publicPath of ["/", "/kitchens", "/kitchens/demo-slug", "/support"]) {
      const response = await proxy(buildRequest(publicPath, [{ name: "veg_mode", value: "1" }]));
      expect(response.status).toBe(200);
    }
    expect(createServerClientMock).not.toHaveBeenCalled();
    expect(getUserMock).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("invokes Supabase session refresh on public routes when an auth cookie exists", async () => {
    const res = await proxy(
      buildRequest("/kitchens", [{ name: "sb-demo-auth-token.0", value: "DO-NOT-LOG-THIS" }])
    );
    expect(res.status).toBe(200);
    expect(createServerClientMock).toHaveBeenCalledTimes(1);
    expect(getUserMock).toHaveBeenCalledTimes(1);
  });

  it("NEVER short-circuits protected routes even when no auth cookie is present", async () => {
    const protectedPaths = [
      "/admin",
      "/chef",
      "/account",
      "/orders",
      "/subscriptions",
      "/addresses",
      "/notifications",
      "/settings",
      "/checkout",
      "/partner/apply",
      "/auth/callback",
    ];

    for (const path of protectedPaths) {
      await proxy(buildRequest(path, []));
    }

    expect(createServerClientMock).toHaveBeenCalledTimes(protectedPaths.length);
    expect(getUserMock).toHaveBeenCalledTimes(protectedPaths.length);
  });
});
