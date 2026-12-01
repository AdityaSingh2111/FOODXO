// @vitest-environment jsdom
// tests/components/pwa-offline-and-splash.test.tsx
// Component rendering and vitest-axe WCAG checks for OfflinePage, OfflineRetryButton, and AppLaunchSplash.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import OfflinePage from "@/app/offline/page";
import { AppLaunchSplash, LAUNCH_SPLASH_STORAGE_KEY } from "@/features/pwa/app-launch-splash";
import { OfflineRetryButton } from "@/features/pwa/offline-retry-button";

describe("Offline Fallback & Non-Blocking Launch Splash", () => {
  it("renders OfflinePage and OfflineRetryButton cleanly with zero axe violations", async () => {
    const reloadMock = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, reload: reloadMock },
    });

    const { container } = render(<OfflinePage />);
    expect(screen.getByRole("heading", { level: 1, name: /You're Offline/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Try Again/i }));
    expect(reloadMock).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();

    const standalone = render(<OfflineRetryButton />);
    expect(standalone.getAllByRole("button", { name: /Try Again/i }).length).toBeGreaterThan(0);
  });

  it("renders non-blocking AppLaunchSplash once per sessionStorage session, fades out in 350ms, and passes axe", async () => {
    window.sessionStorage.clear();
    vi.useFakeTimers();

    const { container, unmount } = render(
      <div>
        <main>
          <h1>Home</h1>
          <button type="button">Order Fresh Meals</button>
        </main>
        <AppLaunchSplash />
      </div>
    );

    const splash = screen.getByTestId("app-launch-splash");
    expect(splash).toHaveClass("pointer-events-none");
    expect(splash).toHaveAttribute("data-state", "visible");
    expect(window.sessionStorage.getItem(LAUNCH_SPLASH_STORAGE_KEY)).toBe("1");

    act(() => vi.advanceTimersByTime(190));
    expect(screen.getByTestId("app-launch-splash")).toHaveAttribute("data-state", "fading");

    act(() => vi.advanceTimersByTime(360));
    expect(screen.queryByTestId("app-launch-splash")).toBeNull();

    vi.useRealTimers();
    expect(await axe(container)).toHaveNoViolations();
    unmount();

    render(<AppLaunchSplash />);
    expect(screen.queryByTestId("app-launch-splash")).toBeNull();
  });
});
