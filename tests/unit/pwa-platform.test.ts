// @vitest-environment jsdom
// tests/unit/pwa-platform.test.ts
// Unit tests for detectPwaPlatform, 7-day dismissal cooldown, standalone suppression, and engagement store.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { brandConfig } from "@/config/brand";
import {
  PWA_DISMISS_COOLDOWN_MS,
  PWA_DISMISS_UNTIL_STORAGE_KEY,
  PWA_ENGAGEMENT_DELAY_MS,
  attachPwaInstallListeners,
  closeInstallGuide,
  detectPwaPlatform,
  dismissInstallBanner,
  getPwaInstallSnapshot,
  openInstallGuide,
  recordPwaPageView,
  resetPwaInstallStoreForTests,
  triggerNativeInstall,
} from "@/lib/pwa/pwa-install-store";

function setNavigatorMock(opts: {
  readonly userAgent: string;
  readonly platform?: string;
  readonly maxTouchPoints?: number;
  readonly standalone?: boolean;
}) {
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value: opts.userAgent,
  });
  Object.defineProperty(window.navigator, "platform", {
    configurable: true,
    value: opts.platform ?? "",
  });
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    configurable: true,
    value: opts.maxTouchPoints ?? 0,
  });
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: opts.standalone ?? false,
  });
}

function setStandaloneMedia(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(display-mode: standalone)" ? matches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("PWA Platform Detection & Reactive Install Store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T12:00:00.000Z"));
    window.localStorage.clear();
    window.sessionStorage.clear();
    setStandaloneMedia(false);
    setNavigatorMock({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
      platform: "Win32",
    });
    resetPwaInstallStoreForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("classifies real user agents accurately across Android, iOS Safari, iOS WebViews, macOS Safari, Desktop Chromium, and Firefox", () => {
    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36",
        "Linux armv8l",
        5
      )
    ).toBe("android-chromium");

    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (Linux; Android 13; SM-S901B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
        "Linux armv8l",
        5
      )
    ).toBe("android-chromium");

    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
        "iPhone",
        5
      )
    ).toBe("ios-safari");

    // iPadOS Safari desktop-class UA identified via MacIntel + maxTouchPoints > 1.
    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
        "MacIntel",
        5
      )
    ).toBe("ios-safari");

    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 Instagram 334.0.0.21.92",
        "iPhone",
        5
      )
    ).toBe("ios-webview");

    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1 WhatsApp/24.11.84",
        "iPhone",
        5
      )
    ).toBe("ios-webview");

    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1",
        "iPhone",
        5
      )
    ).toBe("ios-webview");

    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
        "MacIntel",
        0
      )
    ).toBe("macos-safari");

    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Win32",
        0
      )
    ).toBe("desktop-chromium");

    expect(
      detectPwaPlatform(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0",
        "Win32",
        0
      )
    ).toBe("other");
  });

  it("derives storage key from brandConfig.shortName and enforces a 7-day dismissal cooldown", () => {
    const expectedSlug = brandConfig.shortName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    expect(PWA_DISMISS_UNTIL_STORAGE_KEY).toBe(`${expectedSlug}.pwa.dismissed_until`);

    expect(getPwaInstallSnapshot().isDismissed).toBe(false);
    dismissInstallBanner();
    expect(getPwaInstallSnapshot().isDismissed).toBe(true);

    vi.advanceTimersByTime(PWA_DISMISS_COOLDOWN_MS - 1_000);
    expect(getPwaInstallSnapshot().isDismissed).toBe(true);

    vi.advanceTimersByTime(2_000);
    expect(getPwaInstallSnapshot().isDismissed).toBe(false);
  });

  it("detects standalone mode via display-mode media query or navigator.standalone", () => {
    expect(getPwaInstallSnapshot().isStandalone).toBe(false);
    setStandaloneMedia(true);
    expect(getPwaInstallSnapshot().isStandalone).toBe(true);

    setStandaloneMedia(false);
    setNavigatorMock({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Safari/604.1",
      standalone: true,
    });
    expect(getPwaInstallSnapshot().isStandalone).toBe(true);
  });

  it("gates engagement behind >= 2 route visits or >= 25s session and handles native prompt & guide actions", async () => {
    const onInstalled = vi.fn();
    const detach = attachPwaInstallListeners(onInstalled);

    recordPwaPageView("/");
    expect(getPwaInstallSnapshot().isEngaged).toBe(false);

    vi.advanceTimersByTime(PWA_ENGAGEMENT_DELAY_MS - 100);
    expect(getPwaInstallSnapshot().isEngaged).toBe(false);

    vi.advanceTimersByTime(100);
    expect(getPwaInstallSnapshot().isEngaged).toBe(true);

    // Also verifies route-visit gating on a fresh session.
    window.sessionStorage.clear();
    resetPwaInstallStoreForTests();
    recordPwaPageView("/");
    expect(getPwaInstallSnapshot().isEngaged).toBe(false);
    recordPwaPageView("/kitchens");
    expect(getPwaInstallSnapshot().isEngaged).toBe(true);

    openInstallGuide();
    expect(getPwaInstallSnapshot().isGuideOpen).toBe(true);
    closeInstallGuide();
    expect(getPwaInstallSnapshot().isGuideOpen).toBe(false);

    expect(await triggerNativeInstall()).toBe("unavailable");

    const promptEvt = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ readonly outcome: "accepted" | "dismissed" }>;
    };
    promptEvt.prompt = vi.fn().mockResolvedValue(undefined);
    promptEvt.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(promptEvt);

    expect(promptEvt.defaultPrevented).toBe(true);
    expect(getPwaInstallSnapshot().hasNativePrompt).toBe(true);
    expect(await triggerNativeInstall()).toBe("accepted");
    expect(getPwaInstallSnapshot().isInstalled).toBe(true);

    window.dispatchEvent(new Event("appinstalled"));
    expect(onInstalled).toHaveBeenCalledTimes(1);
    detach();
  });
});
