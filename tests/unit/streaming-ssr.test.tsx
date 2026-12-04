// tests/unit/streaming-ssr.test.tsx
// Verifies non-blocking streaming SSR across HomePage, KitchenDetailPage, and AuthenticatedMarketplaceShell.

import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  cookiesMock,
  getOptionalNavigationSessionMock,
  getOptionalSessionUserMock,
  listFavoritesMock,
  getReorderMock,
  getActiveOrderMock,
  listAddressesMock,
  getPublicKitchensMock,
  getLocalitiesMock,
  getStorefrontMock,
} = vi.hoisted(() => ({
  cookiesMock: vi.fn(),
  getOptionalNavigationSessionMock: vi.fn(),
  getOptionalSessionUserMock: vi.fn(),
  listFavoritesMock: vi.fn(),
  getReorderMock: vi.fn(),
  getActiveOrderMock: vi.fn(),
  listAddressesMock: vi.fn(),
  getPublicKitchensMock: vi.fn(),
  getLocalitiesMock: vi.fn(),
  getStorefrontMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: cookiesMock }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/server/auth/session", () => ({
  getOptionalNavigationSession: getOptionalNavigationSessionMock,
  getOptionalSessionUser: getOptionalSessionUserMock,
}));
vi.mock("@/server/domains/engagement/favorites.service", () => ({
  listOptionalUserFavoriteKitchenIds: listFavoritesMock,
}));
vi.mock("@/server/domains/orders/reorder.service", () => ({
  getLatestReorderBannerForOptionalUser: getReorderMock,
}));
vi.mock("@/server/domains/orders/customer-order-tracker.service", () => ({
  getOptionalCustomerActiveOrder: getActiveOrderMock,
}));
vi.mock("@/server/domains/identity/identity.service", () => ({
  listCurrentUserAddresses: listAddressesMock,
}));
vi.mock("@/server/domains/localities/localities.service", () => ({
  listCachedActiveLocalities: getLocalitiesMock,
  listActiveLocalities: getLocalitiesMock,
}));
vi.mock("@/server/domains/location/location.service", () => ({
  hasUserRequestedLocationWaitlist: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/server/domains/location/request-location", () => ({
  resolveDiscoveryLocation: vi.fn().mockResolvedValue(null),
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
vi.mock("@/server/cache/catalog-cache", () => ({
  getCachedPublicKitchens: getPublicKitchensMock,
  getCachedActiveLocalities: getLocalitiesMock,
  getCachedKitchenStorefrontBySlug: getStorefrontMock,
}));

import KitchenDetailPage from "@/app/kitchens/[slug]/page";
import HomePage from "@/app/page";

import {
  STREAMING_SAMPLE_KITCHEN,
  STREAMING_SAMPLE_LOCALITY,
  deferred,
  makeKitchenStorefrontFixture,
} from "./helpers/streaming-ssr-fixtures";

describe("Pillar 2 Non-Blocking Streaming SSR & Granular Suspense", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getLocalitiesMock.mockResolvedValue([STREAMING_SAMPLE_LOCALITY]);
    getPublicKitchensMock.mockResolvedValue([STREAMING_SAMPLE_KITCHEN]);
    getStorefrontMock.mockResolvedValue(makeKitchenStorefrontFixture());
  });

  it("flushes public HomePage hero & kitchens BEFORE slow auth/reorder/favorite promises resolve", async () => {
    cookiesMock.mockResolvedValue({
      get: () => undefined,
      getAll: () => [{ name: "sb-proj-auth-token", value: "token" }],
    });

    let authResolved = false;
    const slowAuth = deferred<null>();
    const slowReorder = deferred<{
      orderId: string;
      orderNumber: string;
      kitchenId: string;
      kitchenSlug: string;
      kitchenName: string;
      deliveredAt: string;
      itemSummary: string;
      items: readonly { menuItemId: string; name: string; quantity: number }[];
    } | null>();
    const slowFavorites = deferred<string[]>();

    getOptionalNavigationSessionMock.mockReturnValue(slowAuth.promise);
    getOptionalSessionUserMock.mockReturnValue(slowAuth.promise);
    getReorderMock.mockReturnValue(slowReorder.promise);
    listFavoritesMock.mockReturnValue(slowFavorites.promise);
    getActiveOrderMock.mockResolvedValue(null);

    const stream = await renderToReadableStream(await HomePage());
    const reader = stream.getReader() as {
      read: () => Promise<{ readonly done: boolean; readonly value?: Uint8Array }>;
    };
    const decoder = new TextDecoder();

    let initialHtml = "";
    let sawPublicStorefrontBeforeAuth = false;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      if (next.value instanceof Uint8Array) {
        initialHtml += decoder.decode(next.value, { stream: true });
      }
      if (initialHtml.includes("Annapurna Rasoi") && !authResolved) {
        sawPublicStorefrontBeforeAuth = true;
        break;
      }
    }
    expect(sawPublicStorefrontBeforeAuth).toBe(true);

    authResolved = true;
    slowAuth.resolve(null);
    slowFavorites.reject(new Error("Transient favorites outage"));
    slowReorder.resolve({
      orderId: "ord-99",
      orderNumber: "ORD-99",
      kitchenId: "kitchen-1",
      kitchenSlug: "annapurna-rasoi",
      kitchenName: "Annapurna Rasoi",
      deliveredAt: "2026-12-03T12:00:00Z",
      itemSummary: "Rajma Chawal ×1",
      items: [{ menuItemId: "item-1", name: "Rajma Chawal", quantity: 1 }],
    });

    let restHtml = "";
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      if (next.value instanceof Uint8Array) {
        restHtml += decoder.decode(next.value);
      }
    }

    expect(initialHtml + restHtml).toContain("Order Again");
    expect(initialHtml + restHtml).toContain("ORD-99");
  });

  it("skips all personalized auth/address/favorite calls completely for anonymous visitors on /kitchens/[slug]", async () => {
    cookiesMock.mockResolvedValue({
      get: () => undefined,
      getAll: () => [],
    });

    const element = await KitchenDetailPage({
      params: Promise.resolve({ slug: "annapurna-rasoi" }),
      searchParams: Promise.resolve({}),
    });
    const stream = await renderToReadableStream(element);
    const fullHtml = await new Response(stream).text();

    expect(fullHtml).toContain("Annapurna Rasoi");
    expect(getOptionalSessionUserMock).not.toHaveBeenCalled();
    expect(getOptionalNavigationSessionMock).not.toHaveBeenCalled();
    expect(listFavoritesMock).not.toHaveBeenCalled();
    expect(listAddressesMock).not.toHaveBeenCalled();
  });
});
