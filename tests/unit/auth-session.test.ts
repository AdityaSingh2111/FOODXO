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

import { exchangePkceCodeAndCheckAal, getOptionalNavigationSession } from "@/server/auth/session";

function makeServerSupabaseMock(options: {
  readonly user: {
    readonly id: string;
    readonly email?: string | null;
    readonly user_metadata?: Record<string, unknown>;
  } | null;
  readonly profileFullName?: string | null;
  readonly roles?: readonly string[];
}) {
  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: options.user },
        error: options.user ? null : { message: "No session" },
      }),
      exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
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
                  options.profileFullName !== undefined && options.profileFullName !== null
                    ? { full_name: options.profileFullName }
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

  it("prefers live profiles.full_name over auth user_metadata", async () => {
    createServerClientMock.mockResolvedValue(
      makeServerSupabaseMock({
        user: {
          id: "user-1",
          email: "aarav@example.com",
          user_metadata: { full_name: "Stale Metadata Name" },
        },
        profileFullName: "  Aarav Sharma  ",
        roles: ["customer", "chef"],
      })
    );

    const session = await getOptionalNavigationSession();
    expect(session).toEqual({
      userId: "user-1",
      email: "aarav@example.com",
      fullName: "Aarav Sharma",
      roles: ["customer", "chef"],
    });
  });

  it("falls back to user_metadata.name or given_name/family_name when profiles.full_name is empty", async () => {
    createServerClientMock.mockResolvedValueOnce(
      makeServerSupabaseMock({
        user: {
          id: "user-2",
          email: "meera@example.com",
          user_metadata: { full_name: "   ", name: "Meera Nair" },
        },
        profileFullName: "",
        roles: ["customer"],
      })
    );
    expect(await getOptionalNavigationSession()).toEqual({
      userId: "user-2",
      email: "meera@example.com",
      fullName: "Meera Nair",
      roles: ["customer"],
    });

    createServerClientMock.mockResolvedValueOnce(
      makeServerSupabaseMock({
        user: {
          id: "user-3",
          email: "kabir@example.com",
          user_metadata: { given_name: "Kabir", family_name: "Verma" },
        },
        profileFullName: null,
        roles: ["customer"],
      })
    );
    expect(await getOptionalNavigationSession()).toEqual({
      userId: "user-3",
      email: "kabir@example.com",
      fullName: "Kabir Verma",
      roles: ["customer"],
    });
  });

  it("returns fullName: null when neither profile nor metadata provides a name", async () => {
    createServerClientMock.mockResolvedValue(
      makeServerSupabaseMock({
        user: { id: "user-4", email: "nameless@example.com", user_metadata: {} },
        profileFullName: "   ",
        roles: ["customer"],
      })
    );

    expect(await getOptionalNavigationSession()).toEqual({
      userId: "user-4",
      email: "nameless@example.com",
      fullName: null,
      roles: ["customer"],
    });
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

    createServiceRoleClientMock.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "oauth-user-1", full_name: "" },
                  error: null,
                }),
              }),
            }),
            update: updateMock,
          };
        }
        if (table === "user_roles") {
          return {
            select: () => ({
              eq: () => ({
                is: async () => ({ data: [{ role: "customer" }], error: null }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      }),
    });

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
    createServiceRoleClientMock.mockReturnValue({
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "oauth-user-2", full_name: "Custom Profile Name" },
                  error: null,
                }),
              }),
            }),
            update: updateMock,
          };
        }
        if (table === "user_roles") {
          return {
            select: () => ({
              eq: () => ({
                is: async () => ({ data: [{ role: "customer" }], error: null }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      }),
    });

    const outcome2 = await exchangePkceCodeAndCheckAal("pkce-code-2");
    expect(outcome2).toEqual({ ok: true, requiresMfa: false });
    expect(updateMock).not.toHaveBeenCalled();
  });
});
