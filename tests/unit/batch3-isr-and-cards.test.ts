// tests/unit/batch3-isr-and-cards.test.ts
// Unit tests for Batch 3: cookie-free Static/ISR configs, force-dynamic preservation,
// Navigation/Personalization API routes, Server Component KitchenCard payload slimming,
// and /kitchens progressive pagination helpers.

import { readFileSync } from "node:fs";
import path from "node:path";

import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  cookiesMock,
  getOptionalNavSessionMock,
  getOptionalSessionUserMock,
  getOptionalActiveOrderMock,
  listFavoritesMock,
  listAddressesMock,
  getApprovedKitchenMock,
  getLocalitiesMock,
  getPublicKitchensMock,
  getStorefrontMock,
  checkRateLimitMock,
} = vi.hoisted(() => ({
  cookiesMock: vi.fn(),
  getOptionalNavSessionMock: vi.fn(),
  getOptionalSessionUserMock: vi.fn(),
  getOptionalActiveOrderMock: vi.fn(),
  listFavoritesMock: vi.fn(),
  listAddressesMock: vi.fn(),
  getApprovedKitchenMock: vi.fn(),
  getLocalitiesMock: vi.fn(),
  getPublicKitchensMock: vi.fn(),
  getStorefrontMock: vi.fn(),
  checkRateLimitMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: cookiesMock }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/server/auth/session", () => ({
  getOptionalNavigationSession: getOptionalNavSessionMock,
  getOptionalSessionUser: getOptionalSessionUserMock,
}));
vi.mock("@/server/domains/orders/customer-order-tracker.service", () => ({
  getOptionalCustomerActiveOrder: getOptionalActiveOrderMock,
}));
vi.mock("@/server/domains/engagement/favorites.service", () => ({
  listOptionalUserFavoriteKitchenIds: listFavoritesMock,
}));
vi.mock("@/server/domains/identity/identity.service", () => ({
  listCurrentUserAddresses: listAddressesMock,
}));
vi.mock("@/server/domains/kitchens/kitchens.service", () => ({
  getApprovedKitchenById: getApprovedKitchenMock,
}));
vi.mock("@/server/domains/localities/localities.service", () => ({
  listCachedActiveLocalities: getLocalitiesMock,
}));
vi.mock("@/server/cache/catalog-cache", () => ({
  getCachedActiveLocalities: getLocalitiesMock,
  getCachedPublicKitchens: getPublicKitchensMock,
  getCachedKitchenStorefrontBySlug: getStorefrontMock,
}));
vi.mock("@/server/domains/operations/operations.service", () => ({
  getEffectiveRuntimeConfig: vi.fn().mockResolvedValue({
    minOrderPaise: 9900,
    deliveryFeePaise: 2500,
    freeDeliveryThresholdPaise: 49900,
    foodTaxBps: 500,
    deliveryTaxBps: 1800,
    enabledMealCategories: ["lunch", "dinner"],
  }),
}));
vi.mock("@/server/security/rate-limit", () => ({
  checkRateLimit: checkRateLimitMock,
  buildRateLimitHeaders: () => ({}),
}));
vi.mock("@/server/security/request-meta", () => ({
  extractClientIpFromHeaders: () => "127.0.0.1",
}));

import { GET as getPersonalizationRoute } from "@/app/api/kitchens/personalization/route";
import { GET as getNavSessionRoute } from "@/app/api/navigation/session/route";
import { revalidate as foodSafetyRevalidate } from "@/app/food-safety/page";
import KitchenDetailPage, {
  generateStaticParams as generateStorefrontParams,
  revalidate as storefrontRevalidate,
} from "@/app/kitchens/[slug]/page";
import { revalidate as partnerRevalidate } from "@/app/partner/page";
import { revalidate as privacyRevalidate } from "@/app/privacy-policy/page";
import { revalidate as refundRevalidate } from "@/app/refund-policy/page";
import SupportPage, { revalidate as supportRevalidate } from "@/app/support/page";
import { revalidate as termsRevalidate } from "@/app/terms/page";
import { toPublicKitchenCardData } from "@/features/discovery/kitchen-card";
import {
  INITIAL_DIRECTORY_RENDER_LIMIT,
  MAX_DIRECTORY_RENDER_LIMIT,
  buildDirectoryShowMoreUrl,
  parseDirectoryRenderLimit,
} from "@/features/discovery/kitchen-directory-query";
import { PublicMarketplaceShell } from "@/features/navigation/with-marketplace-shell";

import {
  STREAMING_SAMPLE_KITCHEN,
  STREAMING_SAMPLE_LOCALITY,
  makeKitchenStorefrontFixture,
} from "./helpers/streaming-ssr-fixtures";

import type { DiscoveryKitchenSummary } from "@/lib/domain/kitchen-discovery";

const KITCHEN_UUID = "11111111-1111-4111-8111-111111111111";
const CHEF_OWNER_ID = "22222222-2222-4222-8222-222222222222";

describe("Batch 3 Static/ISR Shells, Slim KitchenCard & Pagination", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkRateLimitMock.mockResolvedValue({ allowed: true, remaining: 100 });
    getLocalitiesMock.mockResolvedValue([STREAMING_SAMPLE_LOCALITY]);
    getPublicKitchensMock.mockResolvedValue([STREAMING_SAMPLE_KITCHEN]);
    getStorefrontMock.mockResolvedValue(makeKitchenStorefrontFixture());
    cookiesMock.mockResolvedValue({
      get: () => undefined,
      getAll: () => [],
    });
  });

  it("configures static/editorial/support/storefront routes for ISR with zero cookies() reads", async () => {
    expect(foodSafetyRevalidate).toBeGreaterThan(0);
    expect(partnerRevalidate).toBeGreaterThan(0);
    expect(termsRevalidate).toBeGreaterThan(0);
    expect(privacyRevalidate).toBeGreaterThan(0);
    expect(refundRevalidate).toBeGreaterThan(0);
    expect(supportRevalidate).toBeGreaterThan(0);
    expect(storefrontRevalidate).toBeGreaterThan(0);

    const staticParams = await generateStorefrontParams();
    expect(staticParams).toEqual([{ slug: STREAMING_SAMPLE_KITCHEN.slug }]);

    getPublicKitchensMock.mockRejectedValueOnce(new Error("DB unavailable during offline build"));
    expect(await generateStorefrontParams()).toEqual([]);

    const shellEl = await PublicMarketplaceShell({ children: "Static Child" });
    const shellHtml = await new Response(await renderToReadableStream(shellEl)).text();
    expect(shellHtml).toContain("Static Child");

    const supportEl = await SupportPage();
    const supportHtml = await new Response(await renderToReadableStream(supportEl)).text();
    expect(supportHtml).toContain("Help &amp; Support Hub");

    const storefrontEl = await KitchenDetailPage({
      params: Promise.resolve({ slug: STREAMING_SAMPLE_KITCHEN.slug }),
    });
    const storefrontHtml = await new Response(await renderToReadableStream(storefrontEl)).text();
    expect(storefrontHtml).toContain("Annapurna Rasoi");
    expect(storefrontHtml).toContain("Homestyle North Indian lunches.");
    expect(storefrontHtml).toContain("FSSAI 12345678901234");
    expect(storefrontHtml).toContain("Weekly 6-Meal Lunch Tiffin");
    expect(storefrontHtml).toContain("Rajma Chawal &amp; Raita");
    expect(storefrontHtml).toContain('href="/localities/new-delhi"');
    expect(storefrontHtml).toContain('href="/localities/new-delhi/dwarka"');

    expect(cookiesMock).not.toHaveBeenCalled();
    expect(getOptionalNavSessionMock).not.toHaveBeenCalled();
    expect(getOptionalSessionUserMock).not.toHaveBeenCalled();
  });

  it("keeps transactional and portal routes strictly force-dynamic and KitchenCard free of use client", () => {
    const protectedFiles = [
      "src/app/checkout/page.tsx",
      "src/app/orders/page.tsx",
      "src/app/orders/[id]/page.tsx",
      "src/app/subscriptions/page.tsx",
      "src/app/subscriptions/[id]/page.tsx",
      "src/app/wallet/page.tsx",
      "src/app/addresses/page.tsx",
      "src/app/settings/page.tsx",
      "src/app/chef/layout.tsx",
      "src/app/admin/layout.tsx",
    ];

    for (const relPath of protectedFiles) {
      const content = readFileSync(path.join(process.cwd(), relPath), "utf8");
      expect(content).toMatch(/export const dynamic\s*=\s*["']force-dynamic["']/);
    }

    const kitchenCardSrc = readFileSync(
      path.join(process.cwd(), "src/features/discovery/kitchen-card.tsx"),
      "utf8"
    );
    expect(kitchenCardSrc).not.toMatch(/^\s*["']use client["'];/m);
  });

  it("projects slim PublicKitchenCardData without unused fields and bounds /kitchens show limits", () => {
    const sampleKitchen: DiscoveryKitchenSummary = {
      ...STREAMING_SAMPLE_KITCHEN,
      dietaryTypes: ["veg"],
    };
    const projected = toPublicKitchenCardData(sampleKitchen);
    expect(projected.id).toBe(STREAMING_SAMPLE_KITCHEN.id);
    expect(projected.displayName).toBe(STREAMING_SAMPLE_KITCHEN.displayName);
    expect(projected.hasWeeklyMenuPreview).toBe(false);
    expect("description" in projected).toBe(false);
    expect("searchableDishes" in projected).toBe(false);
    expect("weeklyMenuPreview" in projected).toBe(false);
    expect("latitude" in projected).toBe(false);
    expect("longitude" in projected).toBe(false);
    expect("localityId" in projected).toBe(false);
    expect("updatedAt" in projected).toBe(false);

    expect(parseDirectoryRenderLimit(undefined)).toBe(INITIAL_DIRECTORY_RENDER_LIMIT);
    expect(parseDirectoryRenderLimit("5")).toBe(INITIAL_DIRECTORY_RENDER_LIMIT);
    expect(parseDirectoryRenderLimit("30")).toBe(30);
    expect(parseDirectoryRenderLimit("999")).toBe(MAX_DIRECTORY_RENDER_LIMIT);

    expect(buildDirectoryShowMoreUrl({ q: "Dal", verified: "1", show: "15" }, 30)).toBe(
      "/kitchens?q=Dal&verified=1&show=30"
    );
  });

  it("short-circuits navigation/personalization APIs cleanly for anonymous visitors and guards chef ownership", async () => {
    const anonNavRes = await getNavSessionRoute(
      new Request("https://foodxo.in/api/navigation/session")
    );
    expect(anonNavRes.status).toBe(200);
    expect(anonNavRes.headers.get("Cache-Control")).toContain("no-store");
    expect(await anonNavRes.json()).toMatchObject({ authenticated: false, activeOrder: null });
    expect(getOptionalNavSessionMock).not.toHaveBeenCalled();

    const badPersRes = await getPersonalizationRoute(
      new Request("https://foodxo.in/api/kitchens/personalization?kitchenId=not-a-uuid")
    );
    expect(badPersRes.status).toBe(400);

    cookiesMock.mockResolvedValue({
      get: () => undefined,
      getAll: () => [{ name: "sb-proj-auth-token", value: "tok" }],
    });
    getOptionalNavSessionMock.mockResolvedValue({
      userId: CHEF_OWNER_ID,
      fullName: "Chef Owner",
      email: "chef@example.com",
      roles: ["chef", "customer"],
    });
    getOptionalActiveOrderMock.mockResolvedValue(null);

    const authNavRes = await getNavSessionRoute(
      new Request("https://foodxo.in/api/navigation/session")
    );
    expect(await authNavRes.json()).toMatchObject({
      authenticated: true,
      userId: CHEF_OWNER_ID,
      roles: ["chef", "customer"],
    });

    getOptionalSessionUserMock.mockResolvedValue({
      userId: CHEF_OWNER_ID,
      email: "chef@example.com",
    });
    listFavoritesMock.mockResolvedValue([KITCHEN_UUID]);
    listAddressesMock.mockResolvedValue([]);
    getApprovedKitchenMock.mockResolvedValue({
      id: KITCHEN_UUID,
      owner_profile_id: CHEF_OWNER_ID,
    });

    const persRes = await getPersonalizationRoute(
      new Request(`https://foodxo.in/api/kitchens/personalization?kitchenId=${KITCHEN_UUID}`)
    );
    expect(await persRes.json()).toMatchObject({
      isAuthenticated: true,
      favoriteKitchenIds: [KITCHEN_UUID],
      canChefReply: true,
    });
  });
});
