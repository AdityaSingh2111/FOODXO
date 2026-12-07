// @vitest-environment jsdom
// tests/components/pwa-offline-and-splash.test.tsx
// Component, SSR zero-DOM, pure-CSS Frame-0 handoff timing, and vitest-axe checks for OfflinePage and AppLaunchSplash.

import fs from "node:fs";
import path from "node:path";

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
import {
  AppLaunchSplash,
  LAUNCH_SPLASH_STORAGE_KEY,
  SPLASH_FADE_MS,
  SPLASH_HARD_CAP_MS,
  SPLASH_HOLD_MS,
} from "@/features/pwa/app-launch-splash";
import { OfflineRetryButton } from "@/features/pwa/offline-retry-button";
import { PWA_BOOT_SPLASH_ATTR, PWA_BOOT_SPLASH_START_ATTR } from "@/lib/pwa/pwa-platform";

function mockReducedMotion(reducedMotion: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" && reducedMotion,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("Offline Fallback & Pure-CSS Frame-0 PWA Launch Splash", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    document.documentElement.removeAttribute(PWA_BOOT_SPLASH_ATTR);
    document.documentElement.removeAttribute(PWA_BOOT_SPLASH_START_ATTR);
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

  it("renders zero DOM nodes on SSR and leaves regular web visits at 0ms delay", () => {
    const html = renderToString(<AppLaunchSplash />);
    expect(html).toBe("");

    mockReducedMotion(false);
    const webVisit = render(<AppLaunchSplash />);
    expect(webVisit.container.innerHTML).toBe("");
    expect(document.documentElement.hasAttribute(PWA_BOOT_SPLASH_ATTR)).toBe(false);
    webVisit.unmount();
  });

  it("defines pure-CSS Frame-0 curtain pulse, 220ms fade-out, and 2.2s failsafe in motion.css", () => {
    const motionCss = fs.readFileSync(path.resolve("src/styles/motion.css"), "utf8");
    expect(motionCss).toContain('html[data-pwa-splash="booting"]::before');
    expect(motionCss).toContain('html[data-pwa-splash="booting"]::after');
    expect(motionCss).toContain('html[data-pwa-splash="fading"]::before');
    expect(motionCss).toContain('html[data-pwa-splash="fading"]::after');
    expect(motionCss).toContain("splashEmblemPulse");
    expect(motionCss).toContain("220ms");
    expect(motionCss).toContain("splashFailsafeFade");
    expect(motionCss).toContain("2.2s");
  });

  it("transitions Frame-0 booting curtain to 220ms fading state, records sessionStorage, and removes attributes", () => {
    mockReducedMotion(false);
    vi.useFakeTimers();

    document.documentElement.setAttribute(PWA_BOOT_SPLASH_ATTR, "booting");
    document.documentElement.setAttribute(PWA_BOOT_SPLASH_START_ATTR, String(Date.now()));

    const { container, unmount } = render(<AppLaunchSplash />);
    expect(container.innerHTML).toBe("");
    expect(document.documentElement.getAttribute(PWA_BOOT_SPLASH_ATTR)).toBe("booting");

    // Advances past rAF + 180ms hold to trigger data-pwa-splash="fading"
    act(() => vi.advanceTimersByTime(16 + SPLASH_HOLD_MS + 10));
    expect(document.documentElement.getAttribute(PWA_BOOT_SPLASH_ATTR)).toBe("fading");
    expect(window.sessionStorage.getItem(LAUNCH_SPLASH_STORAGE_KEY)).toBe("1");

    // Removes attributes cleanly after the 220ms fade-out transition
    act(() => vi.advanceTimersByTime(SPLASH_FADE_MS + 10));
    expect(document.documentElement.hasAttribute(PWA_BOOT_SPLASH_ATTR)).toBe(false);
    expect(document.documentElement.hasAttribute(PWA_BOOT_SPLASH_START_ATTR)).toBe(false);
    unmount();
  });

  it("respects elapsed boot time, prefers-reduced-motion immediate fade, and 1100ms hard cap", () => {
    mockReducedMotion(false);
    vi.useFakeTimers();

    // When hydration took >= SPLASH_HOLD_MS, fade starts immediately on the first rAF without extra hold.
    document.documentElement.setAttribute(PWA_BOOT_SPLASH_ATTR, "booting");
    document.documentElement.setAttribute(
      PWA_BOOT_SPLASH_START_ATTR,
      String(Date.now() - SPLASH_HOLD_MS - 50)
    );
    const warmedLaunch = render(<AppLaunchSplash />);
    act(() => vi.advanceTimersByTime(20));
    expect(document.documentElement.getAttribute(PWA_BOOT_SPLASH_ATTR)).toBe("fading");
    act(() => vi.advanceTimersByTime(SPLASH_FADE_MS + 10));
    expect(document.documentElement.hasAttribute(PWA_BOOT_SPLASH_ATTR)).toBe(false);
    warmedLaunch.unmount();

    // Reduced-motion launches skip hold delay and fade immediately.
    window.sessionStorage.clear();
    mockReducedMotion(true);
    document.documentElement.setAttribute(PWA_BOOT_SPLASH_ATTR, "booting");
    document.documentElement.setAttribute(PWA_BOOT_SPLASH_START_ATTR, String(Date.now()));
    const reducedLaunch = render(<AppLaunchSplash />);
    act(() => vi.advanceTimersByTime(20));
    expect(document.documentElement.getAttribute(PWA_BOOT_SPLASH_ATTR)).toBe("fading");
    act(() => vi.advanceTimersByTime(SPLASH_FADE_MS + 10));
    expect(document.documentElement.hasAttribute(PWA_BOOT_SPLASH_ATTR)).toBe(false);
    reducedLaunch.unmount();

    // Stalled rAF still clears attributes cleanly at SPLASH_HARD_CAP_MS.
    window.sessionStorage.clear();
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    document.documentElement.setAttribute(PWA_BOOT_SPLASH_ATTR, "booting");
    document.documentElement.setAttribute(PWA_BOOT_SPLASH_START_ATTR, String(Date.now()));
    const stalledVisit = render(<AppLaunchSplash />);
    act(() => vi.advanceTimersByTime(SPLASH_HARD_CAP_MS + 10));
    expect(document.documentElement.hasAttribute(PWA_BOOT_SPLASH_ATTR)).toBe(false);
    expect(window.sessionStorage.getItem(LAUNCH_SPLASH_STORAGE_KEY)).toBe("1");
    stalledVisit.unmount();
  });
});
