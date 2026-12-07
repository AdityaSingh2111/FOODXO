// @vitest-environment jsdom
// tests/components/notification-bell.test.tsx
// Component & WCAG tests for NotificationBell, visibility-aware Realtime cleanup, and 4-mode Bell rules.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pathnameRef, channelMock, onMock, subscribeMock, removeChannelMock } = vi.hoisted(() => ({
  pathnameRef: { current: "/" },
  channelMock: vi.fn(),
  onMock: vi.fn(),
  subscribeMock: vi.fn(),
  removeChannelMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => pathnameRef.current,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({
    channel: channelMock,
    removeChannel: removeChannelMock,
  }),
}));

import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { resetRealtimeNotificationStoresForTests } from "@/features/notifications/use-realtime-notifications";
import { resetFloatingDockStoreForTests } from "@/lib/ui/floating-dock-store";

import { installCartTestDomMocks } from "./helpers/storefront-cart-fixtures";

function setVisibility(state: "visible" | "hidden") {
  act(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => state,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

describe("NotificationBell, visibility-aware Realtime & 4-mode Chrome", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    pathnameRef.current = "/";
    resetFloatingDockStoreForTests();
    resetRealtimeNotificationStoresForTests();
    installCartTestDomMocks(true);
    setVisibility("visible");

    const channelObj = { on: onMock, subscribe: subscribeMock };
    onMock.mockReturnValue(channelObj);
    subscribeMock.mockReturnValue(channelObj);
    channelMock.mockReturnValue(channelObj);
    removeChannelMock.mockResolvedValue("ok");

    fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          unreadCount: 12,
          notifications: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              category: "order",
              title: "Order accepted — ORD-101",
              body: "Kitchen started prep for your thali.",
              actionUrl: "/orders/ord-101",
              readAt: null,
              createdAt: new Date().toISOString(),
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("caps unread badge at 9+, opens sheet with deep links, persists read state, and passes axe", async () => {
    const view = render(<NotificationBell userId="user-1" />);
    const bell = screen.getByTestId("notification-bell-button");

    await waitFor(() => {
      expect(screen.getByTestId("notification-bell-badge")).toHaveTextContent("9+");
    });
    expect(bell).toHaveAttribute("aria-label", "Notifications (12 unread)");
    expect(await axe(view.container)).toHaveNoViolations();

    fireEvent.click(bell);
    const link = await screen.findByRole(
      "link",
      { name: /Order accepted — ORD-101/i },
      { timeout: 5000 }
    );
    expect(link).toHaveAttribute("href", "/orders/ord-101");

    fireEvent.click(link);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/notifications/unread",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({
            action: "mark_read",
            notificationId: "11111111-1111-4111-8111-111111111111",
          }),
        })
      );
    });

    fireEvent.click(bell);
    const markAll = await screen.findByRole("button", { name: /Mark all read/i });
    fireEvent.click(markAll);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/notifications/unread",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ action: "mark_all_read" }),
        })
      );
    });
  });

  it("tears down Supabase Realtime channel on tab hidden and catches up on visible", async () => {
    render(<NotificationBell userId="user-1" />);
    await waitFor(() => {
      expect(channelMock).toHaveBeenCalledWith("notifications:user-1");
    });
    const initialFetches = fetchMock.mock.calls.length;

    setVisibility("hidden");
    await waitFor(() => {
      expect(removeChannelMock).toHaveBeenCalledTimes(1);
    });

    setVisibility("visible");
    await waitFor(() => {
      expect(channelMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls.length).toBeGreaterThan(initialFetches);
    });
  });

  it("keeps PortalShell channel alive in background when keepAliveInBackground=true", async () => {
    render(<NotificationBell userId="chef-1" keepAliveInBackground />);
    await waitFor(() => {
      expect(channelMock).toHaveBeenCalledWith("notifications:chef-1");
    });
    setVisibility("hidden");
    expect(removeChannelMock).not.toHaveBeenCalled();
  });

  it("renders Bell in discovery & utility chrome when signed in, and omits Bell in transactional mode", async () => {
    pathnameRef.current = "/";
    const disc = render(
      <MarketplaceShell isAuthenticated userId="user-1" chromeMode="discovery">
        <h1>Home</h1>
      </MarketplaceShell>
    );
    expect(await screen.findByTestId("notification-bell-button")).toBeInTheDocument();
    disc.unmount();

    pathnameRef.current = "/checkout";
    render(
      <MarketplaceShell
        isAuthenticated
        userId="user-1"
        chromeMode="transactional"
        mobileHeader={{ title: "Checkout", backHref: "/", showAccount: false }}
      >
        <h1>Checkout</h1>
      </MarketplaceShell>
    );
    expect(screen.queryByTestId("notification-bell-button")).toBeNull();
  });

  it("shares one Realtime channel across MarketplaceHeader & CompactMobileHeader in consumer-tab mode and survives StrictMode", async () => {
    installCartTestDomMocks(false);

    // Enforce @supabase/realtime-js's invariant: .on("postgres_changes", ...) after subscribe()
    // throws on an active channel, and removeChannel removes asynchronously.
    const activeChannels = new Map<
      string,
      {
        topic: string;
        state: "closed" | "joining" | "joined" | "leaving";
        on: (type: string) => unknown;
        subscribe: () => unknown;
      }
    >();

    channelMock.mockImplementation((name: string) => {
      const topic = `realtime:${name}`;
      const existing = activeChannels.get(topic);
      if (existing) {
        return existing;
      }
      const ch = {
        topic,
        state: "closed" as "closed" | "joining" | "joined" | "leaving",
        on(type: string) {
          if (type === "postgres_changes" && (ch.state === "joining" || ch.state === "joined")) {
            throw new Error(
              `cannot add \`postgres_changes\` callbacks for ${topic} after \`subscribe()\`.`
            );
          }
          return ch;
        },
        subscribe() {
          ch.state = "joined";
          return ch;
        },
      };
      activeChannels.set(topic, ch);
      return ch;
    });

    removeChannelMock.mockImplementation(async (ch: { topic?: string }) => {
      await Promise.resolve();
      if (ch.topic) {
        activeChannels.delete(ch.topic);
      }
      return "ok";
    });

    pathnameRef.current = "/subscriptions";
    render(
      <StrictMode>
        <MarketplaceShell
          isAuthenticated
          userId="08d70590-5e2b-419e-b70d-35cf4f5c5353"
          chromeMode="consumer-tab"
          mobileHeader={{ title: "My Tiffins", showAccount: true }}
        >
          <h1>My Tiffins</h1>
        </MarketplaceShell>
      </StrictMode>
    );

    const bells = await screen.findAllByTestId("notification-bell-button");
    expect(bells).toHaveLength(2);

    await waitFor(() => {
      const badges = screen.getAllByTestId("notification-bell-badge");
      expect(badges).toHaveLength(2);
      expect(badges[0]).toHaveTextContent("9+");
      expect(badges[1]).toHaveTextContent("9+");
    });

    expect(channelMock).toHaveBeenCalledWith("notifications:08d70590-5e2b-419e-b70d-35cf4f5c5353");
    const notificationFetches = fetchMock.mock.calls.filter(
      ([url]) => url === "/api/notifications/unread"
    );
    expect(notificationFetches).toHaveLength(1);
  });
});
