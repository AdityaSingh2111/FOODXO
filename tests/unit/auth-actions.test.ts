// tests/unit/auth-actions.test.ts
// Unit tests verifying signOutAction redirects with signed_out reason so Back exits cleanly.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { redirectMock, signOutMock, createServerSupabaseClientMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  signOutMock: vi.fn(),
  createServerSupabaseClientMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

import { signOutAction } from "@/server/actions/auth.actions";

describe("signOutAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createServerSupabaseClientMock.mockResolvedValue({
      auth: { signOut: signOutMock },
    });
  });

  it("signs out the Supabase SSR session and redirects to /auth/login?reason=signed_out", async () => {
    signOutMock.mockResolvedValue({ error: null });

    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT:/auth/login?reason=signed_out");
    expect(signOutMock).toHaveBeenCalledTimes(1);
    expect(redirectMock).toHaveBeenCalledWith("/auth/login?reason=signed_out");
  });

  it("still redirects to /auth/login?reason=signed_out if upstream signOut throws", async () => {
    signOutMock.mockRejectedValue(new Error("network error"));

    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT:/auth/login?reason=signed_out");
    expect(redirectMock).toHaveBeenCalledWith("/auth/login?reason=signed_out");
  });
});
