// @vitest-environment jsdom
// tests/components/deferred-idle-work.test.tsx
// Verifies NotificationBell Realtime/REST and cart draft sync defer until idle & cancel cleanly.

import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { channelMock, removeChannelMock, getChannelsMock } = vi.hoisted(() => ({
  channelMock: vi.fn(),
  removeChannelMock: vi.fn(),
  getChannelsMock: vi.fn(() => []),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/kitchens",
}));

vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({
    channel: channelMock,
    removeChannel: removeChannelMock,
    getChannels: getChannelsMock,
  }),
}));

import {
  resetRealtimeNotificationStoresForTests,
  useRealtimeNotifications,
} from "@/features/notifications/use-realtime-notifications";
import { useOAuthCartDraftSync } from "@/lib/cart/local-cart-sync";
import {
  clearSessionCart,
  readSessionCartSnapshot,
  syncSessionCart,
} from "@/lib/cart/session-cart";

function HookHarness({
  userId,
  authenticated = true,
}: {
  readonly userId: string;
  readonly authenticated?: boolean;
}) {
  useRealtimeNotifications({ userId, enabled: authenticated });
  useOAuthCartDraftSync(authenticated);
  return <div data-testid="harness" />;
}

describe("Pillar 4 Idle Background Deferral & Cancellation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRealtimeNotificationStoresForTests();
    clearSessionCart();
    channelMock.mockReturnValue({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnValue({ topic: "realtime:notifications:u1", state: "joined" }),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ unreadCount: 0, notifications: [], draft: null }),
      })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("defers fetch and Realtime channel creation via requestIdleCallback on initial render", async () => {
    const scheduledCb: (() => void)[] = [];
    const cancelIdleSpy = vi.fn();
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn((cb: () => void) => {
        scheduledCb.push(cb);
        return scheduledCb.length;
      })
    );
    vi.stubGlobal("cancelIdleCallback", cancelIdleSpy);

    const { unmount } = render(<HookHarness userId="u-idle-1" />);

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(channelMock).not.toHaveBeenCalled();
    expect(scheduledCb.length).toBeGreaterThanOrEqual(2);

    await act(async () => {
      for (const cb of scheduledCb) cb();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(globalThis.fetch).toHaveBeenCalledWith("/api/notifications/unread", expect.anything());
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/cart/draft");
    await waitFor(() => {
      expect(channelMock).toHaveBeenCalledWith("notifications:u-idle-1");
    });
    unmount();
  });

  it("cancels pending idle callbacks cleanly when unmounted before idle runs (StrictMode safety)", () => {
    const cancelIdleSpy = vi.fn();
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 42)
    );
    vi.stubGlobal("cancelIdleCallback", cancelIdleSpy);

    const { unmount } = render(<HookHarness userId="u-cancel-1" />);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(channelMock).not.toHaveBeenCalled();

    unmount();
    expect(cancelIdleSpy).toHaveBeenCalledWith(42);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(channelMock).not.toHaveBeenCalled();
  });

  it("falls back cleanly to setTimeout when requestIdleCallback is unavailable without blocking local sessionStorage cart", async () => {
    vi.useFakeTimers();
    Reflect.deleteProperty(window, "requestIdleCallback");

    render(<HookHarness userId="u-timeout-1" />);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(channelMock).not.toHaveBeenCalled();

    // Immediate synchronous local cart updates work before idle sync fires.
    syncSessionCart("kitchen-1", "sched-1", { "item-1": 2 }, { kitchenName: "Home Bowl" });
    expect(readSessionCartSnapshot().itemCount).toBe(2);

    await act(async () => {
      vi.advanceTimersByTime(10);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(globalThis.fetch).toHaveBeenCalled();
    expect(channelMock).toHaveBeenCalledWith("notifications:u-timeout-1");
  });
});
