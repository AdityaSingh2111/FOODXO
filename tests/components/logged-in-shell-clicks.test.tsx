// @vitest-environment jsdom
// tests/components/logged-in-shell-clicks.test.tsx
// Regression audit verifying logged-in navigation, interactive clicks, StrictMode Realtime, and error boundary recovery.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Component, StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pathnameRef, pushMock, refreshMock, channelStateRef } = vi.hoisted(() => ({
  pathnameRef: { current: "/" },
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  channelStateRef: { channels: new Map<string, { topic: string; state: string }>() },
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => pathnameRef.current,
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/server/actions/support.actions", () => ({
  createSupportTicketAction: vi.fn().mockResolvedValue({
    ok: false,
    error: { code: "VALIDATION_ERROR", message: "Validation stub" },
  }),
  replySupportTicketAction: vi.fn().mockResolvedValue({
    ok: false,
    error: { code: "VALIDATION_ERROR", message: "Validation stub" },
  }),
}));
vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({
    getChannels: () => Array.from(channelStateRef.channels.values()),
    channel: (name: string) => {
      const topic = `realtime:${name}`;
      let subscribed = false;
      const entry = { topic, state: "closed" };
      channelStateRef.channels.set(topic, entry);

      const channelObj = {
        get state() {
          return entry.state;
        },
        on: () => {
          if (subscribed) {
            throw new Error(
              `cannot add \`postgres_changes\` callbacks for ${topic} after \`subscribe()\`.`
            );
          }
          return channelObj;
        },
        subscribe: () => {
          subscribed = true;
          entry.state = "joined";
          return channelObj;
        },
      };
      return channelObj;
    },
    removeChannel: vi.fn(async (ch: { readonly topic?: string }) => {
      if (ch.topic) {
        channelStateRef.channels.delete(ch.topic);
      }
      return "ok";
    }),
  }),
}));

import AdminSegmentError from "@/app/admin/error";
import RootError from "@/app/error";
import { PendingActionLink } from "@/components/ui";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { resetRealtimeNotificationStoresForTests } from "@/features/notifications/use-realtime-notifications";
import { SupportHubView } from "@/features/support/support-hub-view";
import { SupportTicketPanel } from "@/features/support/support-ticket-panel";
import { clearSessionCart, syncSessionCart } from "@/lib/cart/session-cart";
import { resetFloatingDockStoreForTests } from "@/lib/ui/floating-dock-store";

import {
  KITCHEN_ID,
  LUNCH_ID,
  TEST_LOCALITIES,
  VEG_ID,
  installCartTestDomMocks,
} from "./helpers/storefront-cart-fixtures";

import type { ErrorInfo, ReactNode } from "react";

class CapturingErrorBoundary extends Component<
  { readonly children: ReactNode; readonly onCatch: (error: Error) => void },
  { readonly caught: Error | null }
> {
  state = { caught: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { caught: error };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    this.props.onCatch(error);
  }

  render() {
    if (this.state.caught) {
      return <div role="alert">Boundary caught: {this.state.caught.message}</div>;
    }
    return this.props.children;
  }
}

const ACTIVE_ORDER = {
  id: "ord-1",
  orderNumber: "ORD-2026-0001",
  status: "preparing" as const,
  kitchenName: "Tiffin Ghar Kitchen",
  totalPaise: 28000,
};

const SAMPLE_NOTIFICATIONS = [
  {
    id: "notif-1",
    category: "order" as const,
    title: "Order confirmed",
    body: "Kitchen started preparing your lunch box.",
    actionUrl: "/orders/ord-1",
    readAt: null,
    createdAt: new Date().toISOString(),
  },
];

describe("Logged-in MarketplaceShell Clicks, Navigation Transitions & Error Boundaries", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    pathnameRef.current = "/";
    window.sessionStorage.clear();
    clearSessionCart();
    resetFloatingDockStoreForTests();
    resetRealtimeNotificationStoresForTests();
    channelStateRef.channels.clear();
    installCartTestDomMocks(false);

    syncSessionCart(
      KITCHEN_ID,
      LUNCH_ID,
      { [VEG_ID]: 1 },
      {
        kitchenName: "Tiffin Ghar Kitchen",
        kitchenSlug: "tiffin-ghar-demo",
        itemsById: {
          [VEG_ID]: { name: "Dal Tadka", unitPricePaise: 14000, dietaryType: "veg", maxAllowed: 4 },
        },
      }
    );

    fetchMock = vi.fn().mockImplementation((input: string | URL) => {
      const url = String(input);
      if (url.includes("/api/notifications/unread")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ unreadCount: 1, notifications: SAMPLE_NOTIFICATIONS }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ draft: null }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    cleanup();
  });

  it("handles StrictMode dual bells, route chrome transitions, and logged-in UI clicks without triggering RootError", async () => {
    const onCatch = vi.fn();

    const { rerender, unmount } = render(
      <StrictMode>
        <CapturingErrorBoundary onCatch={onCatch}>
          <MarketplaceShell
            isAuthenticated
            userId="user-1"
            userName="Asha Verma"
            userEmail="asha@example.com"
            roles={["customer", "chef", "admin"]}
            localities={[...TEST_LOCALITIES]}
            activeLocalitySlug="indiranagar"
            activeOrder={ACTIVE_ORDER}
            chromeMode="discovery"
          >
            <PendingActionLink href="/support">Go to support</PendingActionLink>
          </MarketplaceShell>
        </CapturingErrorBoundary>
      </StrictMode>
    );

    await waitFor(() => expect(screen.getByTestId("notification-bell-button")).toBeInTheDocument());

    // Navigate client-side into an editorial page mounting both desktop and mobile headers simultaneously.
    pathnameRef.current = "/support";
    rerender(
      <StrictMode>
        <CapturingErrorBoundary onCatch={onCatch}>
          <MarketplaceShell
            isAuthenticated
            userId="user-1"
            userName="Asha Verma"
            userEmail="asha@example.com"
            roles={["customer", "chef", "admin"]}
            localities={[...TEST_LOCALITIES]}
            activeLocalitySlug="indiranagar"
            activeOrder={ACTIVE_ORDER}
            chromeMode="editorial"
            mobileHeader={{ title: "Help & Support", backHref: "/", showAccount: true }}
          >
            <SupportHubView
              disputeDeskSlot={
                <SupportTicketPanel
                  initialData={{
                    linkOptions: [
                      {
                        id: "ord-1",
                        type: "order",
                        referenceNumber: "ORD-2026-0001",
                        label: "Order ORD-2026-0001 · Tiffin Ghar Kitchen",
                      },
                    ],
                    tickets: [],
                  }}
                />
              }
            />
          </MarketplaceShell>
        </CapturingErrorBoundary>
      </StrictMode>
    );

    await waitFor(() => expect(screen.getAllByTestId("notification-bell-button").length).toBe(2));

    // Click all interactive logged-in controls to ensure zero render or effect crashes.
    const bells = screen.getAllByTestId("notification-bell-button");
    fireEvent.click(bells[0]!);
    expect(await screen.findByText("Order confirmed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Mark all read/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Close\s+(dialog|sheet)$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    expect(screen.getByRole("link", { name: "Chef Portal" })).toHaveAttribute("href", "/chef");
    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));

    fireEvent.click(screen.getByTestId("header-cart-button"));
    expect(await screen.findByTestId("global-cart-drawer")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Close\s+(dialog|sheet)$/i }));
    await waitFor(() => expect(screen.queryByTestId("global-cart-drawer")).toBeNull());

    fireEvent.click(screen.getByTestId("veg-mode-toggle"));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss active order tracker" }));
    fireEvent.click(screen.getByRole("button", { name: /cut-off/i }));

    const mobileTriggers = screen.getAllByRole("button", { name: "Open mobile account menu" });
    fireEvent.click(mobileTriggers[0]!);
    expect(await screen.findByTestId("mobile-account-sheet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Your orders" }));

    // Transition through consumer-tab & transactional chrome modes as an authenticated user.
    pathnameRef.current = "/orders";
    rerender(
      <StrictMode>
        <CapturingErrorBoundary onCatch={onCatch}>
          <MarketplaceShell
            isAuthenticated
            userId="user-1"
            userName="Asha Verma"
            userEmail="asha@example.com"
            roles={["customer"]}
            chromeMode="consumer-tab"
            mobileHeader={{ title: "Your Orders", showAccount: true }}
          >
            <h1>Your orders</h1>
          </MarketplaceShell>
        </CapturingErrorBoundary>
      </StrictMode>
    );

    pathnameRef.current = "/checkout";
    rerender(
      <StrictMode>
        <CapturingErrorBoundary onCatch={onCatch}>
          <MarketplaceShell
            isAuthenticated
            userId="user-1"
            chromeMode="transactional"
            mobileHeader={{ title: "Checkout", backHref: "/kitchens", showAccount: false }}
          >
            <h1>Checkout</h1>
          </MarketplaceShell>
        </CapturingErrorBoundary>
      </StrictMode>
    );

    expect(onCatch).not.toHaveBeenCalled();
    expect(screen.queryByText(/Boundary caught:/i)).toBeNull();

    const unreadGets = fetchMock.mock.calls.filter(
      ([url, init]) =>
        String(url).includes("/api/notifications/unread") &&
        ((init as RequestInit | undefined)?.method ?? "GET") === "GET"
    );
    expect(unreadGets).toHaveLength(1);
    unmount();
  });

  it("avoids SSR store leakage for NotificationBell and recovers cleanly in RootError & PortalErrorBoundary", async () => {
    const html = renderToString(<NotificationBell userId="ssr-user-only" />);
    expect(html).toContain("Notifications");

    const reloadSpy = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, reload: reloadSpy },
    });

    const resetMock = vi.fn();
    const retryMock = vi.fn();
    const prodRender = render(
      <RootError
        error={Object.assign(new Error("sensitive internal error"), { digest: "dig-123" })}
        reset={resetMock}
        retry={retryMock}
      />
    );
    expect(prodRender.queryByTestId("root-error-dev-diagnostics")).toBeNull();
    fireEvent.click(prodRender.getByRole("button", { name: "Try again" }));
    expect(retryMock).toHaveBeenCalledTimes(1);
    expect(resetMock).not.toHaveBeenCalled();
    expect(await axe(prodRender.container)).toHaveNoViolations();
    prodRender.unmount();

    vi.stubEnv("NODE_ENV", "development");
    const devRender = render(
      <RootError
        error={new Error("ChunkLoadError: Loading chunk app/page failed")}
        reset={resetMock}
      />
    );
    expect(devRender.getByTestId("root-error-dev-diagnostics")).toHaveTextContent(
      "ChunkLoadError: Loading chunk app/page failed"
    );
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    fireEvent.click(devRender.getByRole("button", { name: "Try again" }));
    expect(resetMock).toHaveBeenCalledTimes(1);
    expect(await axe(devRender.container)).toHaveNoViolations();
    devRender.unmount();

    // Portal boundary throttles repeat reload within 30s cooldown window.
    const adminRetry = vi.fn();
    render(
      <AdminSegmentError
        error={new Error("Failed to fetch dynamically imported module /chunk.js")}
        reset={vi.fn()}
        retry={adminRetry}
      />
    );
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("portal-error-dev-diagnostics")).toHaveTextContent(
      "Failed to fetch dynamically imported module"
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(adminRetry).toHaveBeenCalledTimes(1);
  });
});
