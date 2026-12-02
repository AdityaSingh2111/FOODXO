// tests/unit/admin-localities.test.ts
// Unit tests for admin locality Zod validation, aal2 authorization enforcement, and server actions.

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  createLocalityRepoMock,
  getLocalityByIdRepoMock,
  listAllLocalitiesRepoMock,
  setLocalityActiveRepoMock,
  updateLocalityRepoMock,
  createServerSupabaseClientMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  createLocalityRepoMock: vi.fn(),
  getLocalityByIdRepoMock: vi.fn(),
  listAllLocalitiesRepoMock: vi.fn(),
  setLocalityActiveRepoMock: vi.fn(),
  updateLocalityRepoMock: vi.fn(),
  createServerSupabaseClientMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));
vi.mock("@/server/auth/authorize", () => ({
  authorize: authorizeMock,
}));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));
vi.mock("@/server/data/repositories", () => ({
  createLocality: createLocalityRepoMock,
  getLocalityById: getLocalityByIdRepoMock,
  getLocalityBySlug: vi.fn(),
  listActiveLocalities: vi.fn(),
  listAllLocalities: listAllLocalitiesRepoMock,
  setLocalityActive: setLocalityActiveRepoMock,
  updateLocality: updateLocalityRepoMock,
}));

import { AppError } from "@/lib/errors/app-error";
import {
  createLocalitySchema,
  parseLocalityPincodesText,
  slugifyLocalityName,
  toggleLocalityActiveSchema,
  updateLocalitySchema,
} from "@/lib/validation";
import {
  createLocalityAction,
  toggleLocalityActiveAction,
  updateLocalityAction,
} from "@/server/actions/admin-localities.actions";
import {
  createAdminLocality,
  listAdminLocalities,
  toggleAdminLocalityActive,
  updateAdminLocality,
} from "@/server/domains/localities/localities.service";

const VALID_ID = "a02b6204-dc07-46e8-ba1a-6c298d23492a";
const ADMIN_ACTOR = {
  userId: "11111111-1111-4111-8111-111111111111",
  fullName: "Admin Operator",
  phoneE164: "+919876543210",
  roles: ["customer", "admin"] as const,
  aal: "aal2" as const,
};

const SAGARPUR_ROW = {
  id: VALID_ID,
  slug: "sagarpur",
  name: "Sagarpur",
  city: "New Delhi",
  state_name: "Delhi",
  pincodes: ["110046"],
  is_active: true,
  created_at: "2026-12-02T02:33:00.000Z",
  updated_at: "2026-12-02T02:33:00.000Z",
};

describe("Admin locality validation schemas & helpers", () => {
  it("derives slugs and parses unique 6-digit Indian PIN codes", () => {
    expect(slugifyLocalityName("  Sagarpur East  ")).toBe("sagarpur-east");
    expect(slugifyLocalityName("R.K. Puram Sector-4")).toBe("r-k-puram-sector-4");
    expect(parseLocalityPincodesText("110046, 110046 110045;")).toEqual(["110046", "110045"]);
  });

  it("validates create, update, and toggle locality payloads against DB constraints", () => {
    const created = createLocalitySchema.safeParse({
      name: "Sagarpur",
      slug: "sagarpur",
      city: "New Delhi",
      stateName: "Delhi",
      pincodes: ["110046", "110046"],
      isActive: true,
    });
    expect(created.success).toBe(true);
    if (created.success) {
      expect(created.data.pincodes).toEqual(["110046"]);
    }

    expect(
      createLocalitySchema.safeParse({
        name: "Sagarpur",
        slug: "bad slug!",
        city: "New Delhi",
        stateName: "Delhi",
        pincodes: ["110046"],
        isActive: true,
      }).success
    ).toBe(false);

    expect(
      createLocalitySchema.safeParse({
        name: "Sagarpur",
        slug: "sagarpur",
        city: "New Delhi",
        stateName: "Delhi",
        pincodes: ["010046"],
        isActive: true,
      }).success
    ).toBe(false);

    expect(
      updateLocalitySchema.safeParse({
        id: VALID_ID,
        name: "Sagarpur",
        slug: "sagarpur",
        city: "New Delhi",
        stateName: "Delhi",
        pincodes: ["110046"],
        isActive: false,
      }).success
    ).toBe(true);

    expect(toggleLocalityActiveSchema.safeParse({ id: VALID_ID, isActive: false }).success).toBe(
      true
    );
  });
});

describe("Admin locality service & actions", () => {
  const mockDb = { tag: "mock-db" };

  beforeEach(() => {
    vi.clearAllMocks();
    createServerSupabaseClientMock.mockResolvedValue(mockDb);
    authorizeMock.mockResolvedValue(ADMIN_ACTOR);
  });

  it("enforces aal2 admin authorization on reads and mutations", async () => {
    authorizeMock.mockRejectedValueOnce(
      new AppError("MFA_REQUIRED", "Multi-factor authentication (aal2) verification is required.")
    );
    await expect(listAdminLocalities()).rejects.toMatchObject({ code: "MFA_REQUIRED" });

    authorizeMock.mockRejectedValueOnce(
      new AppError("FORBIDDEN", "Insufficient role permissions.")
    );
    const res = await createLocalityAction({
      name: "Sagarpur",
      slug: "sagarpur",
      city: "New Delhi",
      stateName: "Delhi",
      pincodes: ["110046"],
      isActive: true,
    });
    expect(res).toEqual({
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: "Insufficient role permissions.",
      },
    });
    expect(createLocalityRepoMock).not.toHaveBeenCalled();
  });

  it("creates, updates, and toggles localities with NOT_FOUND checks and revalidation", async () => {
    listAllLocalitiesRepoMock.mockResolvedValue([SAGARPUR_ROW]);
    createLocalityRepoMock.mockResolvedValue(SAGARPUR_ROW);
    getLocalityByIdRepoMock.mockResolvedValue(SAGARPUR_ROW);
    updateLocalityRepoMock.mockResolvedValue({ ...SAGARPUR_ROW, pincodes: ["110046", "110045"] });
    setLocalityActiveRepoMock.mockResolvedValue({ ...SAGARPUR_ROW, is_active: false });

    const listed = await listAdminLocalities();
    expect(listed).toEqual([SAGARPUR_ROW]);
    expect(authorizeMock).toHaveBeenCalledWith({
      requiredRole: "admin",
      requireAdminAal2: true,
      client: mockDb,
    });

    const createdResult = await createLocalityAction({
      name: "Sagarpur",
      slug: "sagarpur",
      city: "New Delhi",
      stateName: "Delhi",
      pincodes: ["110046"],
      isActive: true,
    });
    expect(createdResult.ok).toBe(true);
    if (createdResult.ok) {
      expect(createdResult.data).toMatchObject({
        id: VALID_ID,
        slug: "sagarpur",
        name: "Sagarpur",
        stateName: "Delhi",
        pincodes: ["110046"],
        isActive: true,
      });
    }
    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/localities");
    expect(revalidatePathMock).toHaveBeenCalledWith("/kitchens");
    expect(revalidatePathMock).toHaveBeenCalledWith("/partner/apply");

    const updatedResult = await updateLocalityAction({
      id: VALID_ID,
      name: "Sagarpur",
      slug: "sagarpur",
      city: "New Delhi",
      stateName: "Delhi",
      pincodes: ["110046", "110045"],
      isActive: true,
    });
    expect(updatedResult.ok).toBe(true);

    const toggledResult = await toggleLocalityActiveAction({ id: VALID_ID, isActive: false });
    expect(toggledResult.ok).toBe(true);
    if (toggledResult.ok) {
      expect(toggledResult.data.isActive).toBe(false);
    }

    getLocalityByIdRepoMock.mockResolvedValueOnce(null);
    await expect(
      updateAdminLocality({
        id: VALID_ID,
        name: "Sagarpur",
        slug: "sagarpur",
        city: "New Delhi",
        stateName: "Delhi",
        pincodes: ["110046"],
        isActive: true,
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    getLocalityByIdRepoMock.mockResolvedValueOnce(null);
    await expect(
      toggleAdminLocalityActive({ id: VALID_ID, isActive: false })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await createAdminLocality({
      name: "Sagarpur",
      slug: "sagarpur",
      city: "New Delhi",
      stateName: "Delhi",
      pincodes: ["110046"],
      isActive: true,
    });
    expect(createLocalityRepoMock).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        slug: "sagarpur",
        actorId: ADMIN_ACTOR.userId,
      })
    );
  });
});
