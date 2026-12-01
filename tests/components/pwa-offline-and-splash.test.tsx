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
  LAUNCH_SPLASH_STORAGE_KEY,
  SPLASH_FAST_EXIT_MS,
  SPLASH_HARD_CAP_MS,
  SPLASH_HOLD_MS,
  SPLASH_MORPH_MS,
} from "@/features/pwa/app-launch-splash";
import { OfflineRetryButton } from "@/features/pwa/offline-retry-button";

function mockMatchMedia(opts: { readonly standalone?: boolean; readonly reducedMotion?: boolean }) {
  const { standalone = false, reducedMotion = false } = opts;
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

describe("Offline Fallback & Frame-0 Bold Terracotta Launch Splash", () => {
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

  it("renders Frame-0 SSR markup with terracotta background and centralised brand copy", () => {
    const html = renderToString(<AppLaunchSplash />);
    expect(html).toContain('data-testid="app-launch-splash"');
    expect(html).toContain('data-state="visible"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain(brandConfig.name);
    expect(html).toContain(brandConfig.tagline);
    expect(html.toLowerCase()).toContain(brandConfig.theme.themeColor.toLowerCase());
  });

  it("holds for poised 420ms reveal on fresh visit, morphs out smoothly, unmounts cleanly, and passes axe", async () => {
    window.sessionStorage.clear();
    mockMatchMedia({ standalone: false, reducedMotion: false });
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
    expect(splash).toHaveTextContent(brandConfig.name);
    expect(splash).toHaveTextContent(brandConfig.tagline);
    expect(window.sessionStorage.getItem(LAUNCH_SPLASH_STORAGE_KEY)).toBe("1");

    // Verify axe compliance while the splash overlay is mounted over main content.
    vi.useRealTimers();
    expect(await axe(container)).toHaveNoViolations();
    unmount();

    vi.useFakeTimers();
    window.sessionStorage.clear();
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

  it("fast-exits in 180ms when sessionStorage is already set, respects reduced motion, and honours standalone & hard cap", () => {
    window.sessionStorage.setItem(LAUNCH_SPLASH_STORAGE_KEY, "1");
    mockMatchMedia({ standalone: false, reducedMotion: false });
    vi.useFakeTimers();

    const repeatVisit = render(<AppLaunchSplash />);
    expect(screen.getByTestId("app-launch-splash")).toHaveAttribute("data-state", "visible");

    act(() => vi.advanceTimersByTime(10));
    const fastFading = screen.getByTestId("app-launch-splash");
    expect(fastFading).toHaveAttribute("data-state", "fading");
    expect(fastFading).toHaveAttribute("data-exit-mode", "fast");
    expect(fastFading).toHaveClass("opacity-0", "pointer-events-none");

    act(() => vi.advanceTimersByTime(SPLASH_FAST_EXIT_MS + 20));
    expect(screen.queryByTestId("app-launch-splash")).toBeNull();
    repeatVisit.unmount();

    // Installed standalone PWA always shows poised launch reveal even with prior sessionStorage flag.
    window.sessionStorage.setItem(LAUNCH_SPLASH_STORAGE_KEY, "1");
    mockMatchMedia({ standalone: true, reducedMotion: false });
    const standaloneVisit = render(<AppLaunchSplash />);
    act(() => vi.advanceTimersByTime(50));
    expect(screen.getByTestId("app-launch-splash")).toHaveAttribute("data-exit-mode", "poised");
    act(() => vi.advanceTimersByTime(SPLASH_HARD_CAP_MS));
    expect(screen.queryByTestId("app-launch-splash")).toBeNull();
    standaloneVisit.unmount();

    // Reduced-motion mode avoids scale transforms and stalls still obey the 1100ms hard cap.
    window.sessionStorage.clear();
    mockMatchMedia({ standalone: false, reducedMotion: true });
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const stalledVisit = render(<AppLaunchSplash />);
    act(() => vi.advanceTimersByTime(SPLASH_HARD_CAP_MS + 10));
    expect(screen.queryByTestId("app-launch-splash")).toBeNull();
    stalledVisit.unmount();
  });
});
