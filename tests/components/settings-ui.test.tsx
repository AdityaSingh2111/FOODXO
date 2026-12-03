// @vitest-environment jsdom
// tests/components/settings-ui.test.tsx
// Component & vitest-axe WCAG tests for /settings preferences, iOS/Desktop Push opt-in, DPDP tools, and ChunkRecovery.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const {
  updatePrefsMock,
  sendTestPushMock,
  requestDeletionMock,
  cancelDeletionMock,
  openInstallGuideMock,
} = vi.hoisted(() => ({
  updatePrefsMock: vi.fn(),
  sendTestPushMock: vi.fn(),
  requestDeletionMock: vi.fn(),
  cancelDeletionMock: vi.fn(),
  openInstallGuideMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/server/actions/settings.actions", () => ({
  updateNotificationPreferencesAction: updatePrefsMock,
  sendTestPushNotificationAction: sendTestPushMock,
  requestAccountDeletionAction: requestDeletionMock,
  cancelAccountDeletionAction: cancelDeletionMock,
}));
vi.mock("@/lib/pwa/pwa-install-store", async () => {
  const actual = await vi.importActual("@/lib/pwa/pwa-install-store");
  return { ...actual, openInstallGuide: openInstallGuideMock };
});

import { ChunkErrorRecovery } from "@/features/pwa/chunk-error-recovery";
import { PushOptInCard } from "@/features/settings/push-opt-in-card";
import { SettingsView } from "@/features/settings/settings-view";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const BASE_SNAPSHOT = {
  userId: "user-1",
  email: "asha@example.test",
  fullName: "Asha Sharma",
  isChef: true,
  isAal2: false,
  mfaEnrolled: true,
  vapidPublicKey:
    "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8",
  activePushDevices: 1,
  deletionRequestedAt: null,
  deletionReason: null,
  preferences: {
    userId: "user-1",
    inAppEnabled: true,
    emailEnabled: true,
    pushEnabled: true,
    orderUpdates: true,
    subscriptionUpdates: true,
    marketingOptIn: false,
  },
} as const;

describe("Settings Hub, Web Push Opt-In, DPDP & ChunkErrorRecovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0",
    });
    updatePrefsMock.mockResolvedValue({
      ok: true,
      data: { ...BASE_SNAPSHOT.preferences, marketingOptIn: true },
    });
    sendTestPushMock.mockResolvedValue({ ok: true, data: { sentCount: 1 } });
    requestDeletionMock.mockResolvedValue({
      ok: true,
      data: { deletionRequestedAt: "2026-12-03T10:00:00.000Z" },
    });
    cancelDeletionMock.mockResolvedValue({ ok: true, data: { ok: true } });

    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: false,
        media: "(display-mode: standalone)",
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders SettingsView with single h1, preference toggles, DPDP export/deletion, and 0 axe violations", async () => {
    const view = render(<SettingsView snapshot={BASE_SNAPSHOT} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Download My Data/i })).toHaveAttribute(
      "href",
      "/api/account/export"
    );
    expect(screen.getByRole("link", { name: /Chef Profile/i })).toHaveAttribute(
      "href",
      "/chef/profile"
    );

    fireEvent.click(screen.getByRole("switch", { name: /Marketing Opt-In/i }));
    fireEvent.click(screen.getByRole("button", { name: /Save Preferences/i }));
    await waitFor(() => expect(updatePrefsMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /Request Account Deletion/i }));
    const confirmInput = await screen.findByLabelText(/Type DELETE to confirm/i);
    fireEvent.change(confirmInput, { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit Deletion Request/i }));
    await waitFor(() =>
      expect(requestDeletionMock).toHaveBeenCalledWith({ confirmation: "DELETE" })
    );

    expect(await axe(view.container)).toHaveNoViolations();
  });

  it("shows Add-to-Home-Screen guidance on non-standalone iOS Safari instead of Notification.requestPermission", () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
    });

    render(
      <PushOptInCard
        vapidPublicKey={BASE_SNAPSHOT.vapidPublicKey}
        initialPushEnabled={false}
        initialDeviceCount={0}
      />
    );
    expect(
      screen.getByText(/Install to Home Screen to enable native push alerts/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /How to Install App/i }));
    expect(openInstallGuideMock).toHaveBeenCalledTimes(1);
  });

  it("subscribes via browser PushManager and triggers Send Test Push on explicit click", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const subscribeSpy = vi.fn().mockResolvedValue({
      endpoint: "https://fcm.googleapis.com/fcm/send/device-123456789",
      toJSON: () => ({
        endpoint: "https://fcm.googleapis.com/fcm/send/device-123456789",
        keys: { p256dh: "p256dh-test-key-123456", auth: "auth-key-1234" },
      }),
    });
    const requestPermSpy = vi.fn().mockResolvedValue("granted");
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: function PushManager() {},
    });
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: { permission: "default", requestPermission: requestPermSpy },
    });
    Object.defineProperty(window.navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue({ pushManager: { subscribe: subscribeSpy } }),
        ready: Promise.resolve({ pushManager: { subscribe: subscribeSpy } }),
      },
    });

    render(
      <PushOptInCard
        vapidPublicKey={BASE_SNAPSHOT.vapidPublicKey}
        initialPushEnabled={false}
        initialDeviceCount={0}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Enable Push Notifications/i }));
    await waitFor(() => expect(requestPermSpy).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/notifications/push-subscription",
        expect.objectContaining({ method: "POST" })
      )
    );
    fireEvent.click(await screen.findByRole("button", { name: /Send Test Push/i }));
    await waitFor(() => expect(sendTestPushMock).toHaveBeenCalledTimes(1));
  });

  it("triggers a single loop-guarded reload on ChunkLoadError and throttles repeats", () => {
    const reloadSpy = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { reload: reloadSpy },
    });

    render(<ChunkErrorRecovery />);
    act(() => {
      window.dispatchEvent(
        new ErrorEvent("error", { message: "ChunkLoadError: Loading chunk 99 failed" })
      );
      window.dispatchEvent(
        new ErrorEvent("error", { message: "ChunkLoadError: Loading chunk 100 failed" })
      );
    });
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});
