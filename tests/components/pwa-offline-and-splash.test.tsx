// @vitest-environment jsdom
// tests/components/pwa-offline-and-splash.test.tsx
// Component, SSR Frame-0, timing, and vitest-axe WCAG checks for OfflinePage and AppLaunchSplash.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import OfflinePage from "@/app/offline/page";
import { brandConfig } from "@/config/brand";
import {
  AppLaunchSplash,
  SPLASH_HARD_CAP_MS,
  SPLASH_HOLD_MS,
  SPLASH_MORPH_MS,
} from "@/features/pwa/app-launch-splash";
import { OfflineRetryButton } from "@/features/pwa/offline-retry-button";

function mockMatchMedia(opts: {
  readonly standalone?: boolean;
  readonly navStandalone?: boolean;
  readonly reducedMotion?: boolean;
}) {
  const { standalone = false, navStandalone = false, reducedMotion = false } = opts;
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: navStandalone,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches:
        (query === "(display-mode: standalone)" && standalone) ||
        (query === "(prefers-reduced-motion: reduce)" && reducedMotion),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("Offline Fallback & Standalone-Only PWA Launch Splash", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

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

  it("renders null on SSR and regular web browser visits with 0ms delay", () => {
    const html = renderToString(<AppLaunchSplash />);
    expect(html).toBe("");

    mockMatchMedia({ standalone: false, navStandalone: false, reducedMotion: false });
    const webVisit = render(<AppLaunchSplash />);
    expect(screen.queryByTestId("app-launch-splash")).toBeNull();
    webVisit.unmount();
  });

  it("renders terracotta splash strictly for standalone PWA launches, morphs out smoothly, and passes axe", async () => {
    mockMatchMedia({ standalone: true, reducedMotion: false });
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
    expect(splash).toHaveAttribute("aria-hidden", "true");
    expect(splash).toHaveAttribute("data-state", "visible");
    expect(splash).toHaveAttribute("data-exit-mode", "poised");
    expect(splash).toHaveTextContent(brandConfig.name);
    expect(splash).toHaveTextContent(brandConfig.tagline);

    vi.useRealTimers();
    expect(await axe(container)).toHaveNoViolations();
    unmount();

    vi.useFakeTimers();
    const secondMount = render(<AppLaunchSplash />);

    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByTestId("app-launch-splash")).toHaveAttribute("data-state", "visible");

    act(() => vi.advanceTimersByTime(16 + SPLASH_HOLD_MS - 300 + 20));
    const fading = screen.getByTestId("app-launch-splash");
    expect(fading).toHaveAttribute("data-state", "fading");
    expect(fading).toHaveClass("opacity-0", "scale-[1.05]", "pointer-events-none");

    act(() => vi.advanceTimersByTime(SPLASH_MORPH_MS + 20));
    expect(screen.queryByTestId("app-launch-splash")).toBeNull();
    secondMount.unmount();
  });

  it("supports iOS navigator.standalone, reduced-motion fast exit, and 1100ms hard cap", () => {
    mockMatchMedia({ standalone: false, navStandalone: true, reducedMotion: true });
    vi.useFakeTimers();

    const iosStandalone = render(<AppLaunchSplash />);
    expect(screen.getByTestId("app-launch-splash")).toHaveAttribute("data-state", "visible");
    act(() => vi.advanceTimersByTime(150));
    const fading = screen.getByTestId("app-launch-splash");
    expect(fading).toHaveAttribute("data-state", "fading");
    expect(fading).toHaveAttribute("data-exit-mode", "fast");
    act(() => vi.advanceTimersByTime(250));
    expect(screen.queryByTestId("app-launch-splash")).toBeNull();
    iosStandalone.unmount();

    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const stalledVisit = render(<AppLaunchSplash />);
    act(() => vi.advanceTimersByTime(SPLASH_HARD_CAP_MS + 10));
    expect(screen.queryByTestId("app-launch-splash")).toBeNull();
    stalledVisit.unmount();
  });
});
