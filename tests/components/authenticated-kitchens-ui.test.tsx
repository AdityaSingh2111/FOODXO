// @vitest-environment jsdom
// tests/components/authenticated-kitchens-ui.test.tsx
// Regression test verifying logged-in /kitchens navigation, personalization hydration, overlays, and buttons remain responsive.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, refreshMock, channelMock, removeChannelMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  channelMock: vi.fn(),
  removeChannelMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    prefetch: _prefetch,
    ...props
  }: React.ComponentProps<"a"> & { href: string; prefetch?: boolean | undefined }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/kitchens",
  useRouter: () => ({ push: pushMock, refresh: refreshMock, replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/server/actions/growth-location.actions", () => ({
  recordLocationDemandWaitlistAction: vi.fn(),
  lookupLocalityByPincodeAction: vi.fn(),
}));
vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({
    channel: channelMock,
    removeChannel: removeChannelMock,
    getChannels: () => [],
  }),
}));

import { brandConfig } from "@/config/brand";
import {
  DiscoveryPersonalizationHydrator,
  DiscoveryPersonalizationProvider,
} from "@/features/discovery/discovery-personalization-context";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { HeaderAuthCluster } from "@/features/navigation/header-auth-controls";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { resetRealtimeNotificationStoresForTests } from "@/features/notifications/use-realtime-notifications";
import { PwaInstallBanner } from "@/features/pwa/pwa-install-banner";
import { clearSessionCart } from "@/lib/cart/session-cart";
import { resetFloatingDockStoreForTests } from "@/lib/ui/floating-dock-store";

import type { PublicKitchenCardData } from "@/features/discovery/kitchen-card";

const AUTH_USER_ID = "a02b6204-dc07-46e8-ba1a-6c298d23492a";
const SAMPLE_KITCHEN: PublicKitchenCardData = {
  id: "kitchen-auth-1",
  slug: "annapurna-rasoi",
  displayName: "Annapurna Rasoi",
  description: "Homestyle thalis and fresh phulkas.",
  isAcceptingOrders: true,
  fssaiNumber: "12345678901234",
  localityName: "Dwarka",
  isPureVeg: true,
  isVerifiedChef: true,
  avgRating: 4.8,
  reviewCount: 24,
  lowestPerMealPaise: 14900,
};

function installDomMocks() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
  Object.defineProperty(window, "ResizeObserver", {
    configurable: true,
    value: class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  Object.defineProperty(window, "IntersectionObserver", {
    configurable: true,
    value: class IntersectionObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
}

describe("Authenticated /kitchens UI Responsiveness & Personalization Regression", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearSessionCart();
    resetFloatingDockStoreForTests();
    resetRealtimeNotificationStoresForTests();
    installDomMocks();
    channelMock.mockReturnValue({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnValue({ topic: `realtime:notifications:${AUTH_USER_ID}` }),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/favorites/toggle") {
          return { ok: true, status: 200, json: async () => ({ favorited: false }) };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ unreadCount: 1, notifications: [], draft: null }),
        };
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders signed-in /kitchens without hydrator loops, blocking overlays, or axe errors and handles button clicks", async () => {
    let hydratorSiblingRenders = 0;
    function RenderCounterProbe() {
      hydratorSiblingRenders += 1;
      return null;
    }

    const renderPageTree = () => (
      <>
        <MarketplaceShell
          isAuthenticated={false}
          chromeMode="discovery"
          localities={[{ id: "loc-1", slug: "dwarka", name: "Dwarka" }]}
          headerAuthSlot={
            <HeaderAuthCluster
              isAuthenticated
              userId={AUTH_USER_ID}
              userName="Aarav Sharma"
              userEmail="aarav@example.com"
              roles={["customer"]}
              showNotifications
            />
          }
        >
          <DiscoveryPersonalizationProvider>
            <DiscoveryPersonalizationHydrator
              value={{
                isAuthenticated: true,
                favoriteKitchenIds: ["kitchen-auth-1"],
                canChefReply: false,
                customerAddresses: [],
              }}
            />
            <RenderCounterProbe />
            <KitchenDirectoryFilters
              localities={[{ id: "loc-1", slug: "dwarka", name: "Dwarka" }]}
              activeLocalitySlug={null}
              searchQuery=""
              acceptingOnly={false}
              matchedCount={1}
            />
            <KitchenCard kitchen={SAMPLE_KITCHEN} isFavorited={false} isAuthenticated={false} />
          </DiscoveryPersonalizationProvider>
        </MarketplaceShell>
        <PwaInstallBanner />
      </>
    );

    const { baseElement, rerender } = render(renderPageTree());

    // Wait for hydrator update; confirm bounded renders (no infinite loop) and Saved revealed.
    await screen.findByRole("button", { name: "Saved" });
    const initialFavBtn = screen.getByTestId("favorite-kitchen-button");
    await waitFor(() => expect(initialFavBtn).toHaveAttribute("aria-pressed", "true"));
    expect(hydratorSiblingRenders).toBeLessThan(6);

    // Re-rendering with fresh literal value object must not loop or spike renders.
    rerender(renderPageTree());
    expect(hydratorSiblingRenders).toBeLessThan(10);

    // Zero invisible backdrops or modal overlays should block clicks while sheets are closed.
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.querySelector(".fixed.inset-0")).toBeNull();

    // Directory filter pills & favorite heart remain clickable.
    fireEvent.click(screen.getByRole("button", { name: `${brandConfig.name} Verified` }));
    expect(pushMock).toHaveBeenCalledWith("/kitchens?verified=1", { scroll: false });

    fireEvent.click(screen.getByRole("button", { name: "Saved" }));
    expect(pushMock).toHaveBeenCalledWith("/kitchens?saved=1", { scroll: false });

    const favBtn = screen.getByTestId("favorite-kitchen-button");
    fireEvent.click(favBtn);
    expect(favBtn).toHaveAttribute("aria-pressed", "false");
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith("/api/favorites/toggle", expect.anything());
    });

    // Header navigation controls (Account menu, NotificationBell, Cart, Filters) open responsively.
    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    expect(screen.getByRole("link", { name: "Your orders" })).toBeVisible();

    fireEvent.click(await screen.findByTestId("notification-bell-button", {}, { timeout: 5000 }));
    expect(
      await screen.findByRole("heading", { name: "Notifications" }, { timeout: 5000 })
    ).toBeVisible();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByTestId("header-cart-button"));
    expect(
      await screen.findByRole("heading", { name: "Your Tiffin Box" }, { timeout: 5000 })
    ).toBeVisible();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(
      await screen.findByRole("button", { name: "Apply Filters" }, { timeout: 5000 })
    ).toBeVisible();
    expect(await axe(baseElement)).toHaveNoViolations();
  });
});
