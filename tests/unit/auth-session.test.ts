// tests/unit/auth-session.test.ts
// Unit tests verifying navigation session display-name resolution and OAuth profile backfill.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createServerClientMock, createServiceRoleClientMock, redirectMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
  createServiceRoleClientMock: vi.fn(),
  redirectMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerClientMock,
}));

vi.mock("@/server/data/supabase/service", () => ({
  createServiceRoleClient: createServiceRoleClientMock,
}));

import {
  exchangePkceCodeAndCheckAal,
  getOptionalNavigationSession,
  hasVerifiedSessionUser,
  verifyEmailOtpAndCheckAal,
} from "@/server/auth/session";

function makeServerSupabaseMock(options: {
  readonly user: {
    readonly id: string;
    readonly email?: string | null;
    readonly user_metadata?: Record<string, unknown>;
  } | null;
  readonly profileFullName?: string | null;
  readonly profileIsActive?: boolean;
  readonly roles?: readonly string[];
}) {
  const getUser = vi.fn().mockResolvedValue({
    data: { user: options.user },
    error: options.user ? null : { message: "No session" },
  });
  return {
    auth: {
      getUser,
      getClaims: vi.fn().mockResolvedValue({
        data: {
          claims: options.user
            ? {
                sub: options.user.id,
                email: options.user.email ?? undefined,
                user_metadata: options.user.user_metadata ?? {},
              }
            : null,
        },
        error: options.user ? null : { message: "No session" },
      }),
      exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
      verifyOtp: vi.fn().mockResolvedValue({ error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
          data: { currentLevel: "aal1", nextLevel: "aal1" },
          error: null,
        }),
      },
    },
    from: vi.fn((table: string) => {
      if (table === "user_roles") {
        return {
          select: () => ({
            eq: () => ({
              is: async () => ({
                data: (options.roles ?? []).map((role) => ({ role })),
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data:
                  options.profileFullName != null
                    ? {
                        full_name: options.profileFullName,
                        is_active: options.profileIsActive ?? true,
                      }
                    : null,
                error: null,
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table query: ${table}`);
    }),
  };
}

function makeServiceRoleMock(
  profile: { readonly id: string; readonly full_name: string },
  updateMock: ReturnType<typeof vi.fn>
) {
  return {
    from: vi.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: profile, error: null }) }),
          }),
          update: updateMock,
        };
      }
      if (table === "user_roles") {
        return {
          select: () => ({
            eq: () => ({ is: async () => ({ data: [{ role: "customer" }], error: null }) }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };
}

describe("getOptionalNavigationSession & OAuth profile name resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns null when no user session is active", async () => {
    createServerClientMock.mockResolvedValue(makeServerSupabaseMock({ user: null }));
    expect(await getOptionalNavigationSession()).toBeNull();
  });

  it("prefers live profiles.full_name over auth user_metadata and skips getUser", async () => {
    const supabaseMock = makeServerSupabaseMock({
      user: {
        id: "user-1",
        email: "aarav@example.com",
        user_metadata: { full_name: "Stale Metadata Name" },
      },
      profileFullName: "  Aarav Sharma  ",
      roles: ["customer", "chef"],
    });
    createServerClientMock.mockResolvedValue(supabaseMock);

    const session = await getOptionalNavigationSession();
    expect(session).toEqual({
      userId: "user-1",
      email: "aarav@example.com",
      fullName: "Aarav Sharma",
      roles: ["customer", "chef"],
    });
    expect(supabaseMock.auth.getClaims).toHaveBeenCalledTimes(1);
    expect(supabaseMock.auth.getUser).not.toHaveBeenCalled();
  });

  it("falls back to metadata name or given/family name, or null when empty", async () => {
    for (const testCase of [
      {
        id: "user-2",
        email: "meera@example.com",
        meta: { full_name: "   ", name: "Meera Nair" },
        profileFullName: "",
        expected: "Meera Nair",
      },
      {
        id: "user-3",
        email: "kabir@example.com",
        meta: { given_name: "Kabir", family_name: "Verma" },
        profileFullName: null,
        expected: "Kabir Verma",
      },
      {
        id: "user-4",
        email: "nameless@example.com",
        meta: {},
        profileFullName: "   ",
        expected: null,
      },
    ]) {
      createServerClientMock.mockResolvedValueOnce(
        makeServerSupabaseMock({
          user: { id: testCase.id, email: testCase.email, user_metadata: testCase.meta },
          profileFullName: testCase.profileFullName,
          roles: ["customer"],
        })
      );
      expect(await getOptionalNavigationSession()).toEqual({
        userId: testCase.id,
        email: testCase.email,
        fullName: testCase.expected,
        roles: ["customer"],
      });
    }
  });

  it("backfills empty OAuth profiles.full_name during PKCE exchange without overwriting existing names", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    const updateEqMock = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn(() => ({ eq: updateEqMock }));

    createServerClientMock.mockResolvedValue(
      makeServerSupabaseMock({
        user: {
          id: "oauth-user-1",
          email: "oauth@example.com",
          user_metadata: { full_name: "", name: "Priya Rao" },
        },
      })
    );

    createServiceRoleClientMock.mockReturnValue(
      makeServiceRoleMock({ id: "oauth-user-1", full_name: "" }, updateMock)
    );

    const outcome = await exchangePkceCodeAndCheckAal("pkce-code");
    expect(outcome).toEqual({ ok: true, requiresMfa: false });
    expect(updateMock).toHaveBeenCalledWith({ full_name: "Priya Rao" });
    expect(updateEqMock).toHaveBeenCalledWith("id", "oauth-user-1");

    // Existing non-empty profile name is preserved untouched.
    vi.clearAllMocks();
    createServerClientMock.mockResolvedValue(
      makeServerSupabaseMock({
        user: {
          id: "oauth-user-2",
          email: "oauth2@example.com",
          user_metadata: { name: "OAuth Name" },
        },
      })
    );
    createServiceRoleClientMock.mockReturnValue(
      makeServiceRoleMock({ id: "oauth-user-2", full_name: "Custom Profile Name" }, updateMock)
    );

    const outcome2 = await exchangePkceCodeAndCheckAal("pkce-code-2");
    expect(outcome2).toEqual({ ok: true, requiresMfa: false });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("verifies cross-device token_hash OTP links and checks live getUser() session", async () => {
    createServerClientMock.mockResolvedValue(
      makeServerSupabaseMock({
        user: {
          id: "otp-user-1",
          email: "otp@example.com",
          user_metadata: { full_name: "Asha" },
        },
      })
    );
    createServiceRoleClientMock.mockReturnValue(
      makeServiceRoleMock({ id: "otp-user-1", full_name: "Asha" }, vi.fn())
    );

    const outcome = await verifyEmailOtpAndCheckAal("token-hash-abc", "recovery");
    expect(outcome).toEqual({ ok: true, requiresMfa: false });
    expect(await hasVerifiedSessionUser()).toBe(true);
  });

  it("returns null from getOptionalNavigationSession when user was deleted or deactivated", async () => {
    createServerClientMock.mockResolvedValueOnce(
      makeServerSupabaseMock({
        user: {
          id: "deleted-user-1",
          email: "deleted@example.com",
          user_metadata: { full_name: "Deleted User" },
        },
        profileFullName: null,
        roles: [],
      })
    );
    expect(await getOptionalNavigationSession()).toBeNull();

    createServerClientMock.mockResolvedValueOnce(
      makeServerSupabaseMock({
        user: {
          id: "inactive-user-1",
          email: "inactive@example.com",
          user_metadata: { full_name: "Suspended User" },
        },
        profileFullName: "Suspended User",
        profileIsActive: false,
        roles: ["customer"],
      })
    );
    expect(await getOptionalNavigationSession()).toBeNull();
  });
});
