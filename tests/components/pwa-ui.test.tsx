// @vitest-environment jsdom
// tests/components/pwa-ui.test.tsx
// Component interaction and vitest-axe WCAG tests for PwaInstallBanner, PwaInstallGuideSheet, and BrandFooter Install App trigger.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pathnameMock } = vi.hoisted(() => ({ pathnameMock: vi.fn(() => "/") }));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ usePathname: pathnameMock }));

import { BrandFooter } from "@/components/brand/brand-footer";
import { toast } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { PwaInstallBanner } from "@/features/pwa/pwa-install-banner";
import { PwaInstallGuideSheet } from "@/features/pwa/pwa-install-guide-sheet";
import {
  PWA_DISMISS_UNTIL_STORAGE_KEY,
  PWA_ENGAGEMENT_DELAY_MS,
  openInstallGuide,
  recordPwaPageView,
  resetPwaInstallStoreForTests,
} from "@/lib/pwa/pwa-install-store";

interface MockBeforeInstallPromptEvent extends Event {
  prompt: ReturnType<typeof vi.fn>;
  userChoice: Promise<{ readonly outcome: "accepted" | "dismissed" }>;
}

function createBeforeInstallPromptEvent(
  outcome: "accepted" | "dismissed" = "accepted"
): MockBeforeInstallPromptEvent {
  const event = new Event("beforeinstallprompt", {
    cancelable: true,
  }) as MockBeforeInstallPromptEvent;
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

function mockEnv(opts: {
  readonly userAgent: string;
  readonly platform?: string;
  readonly maxTouchPoints?: number;
  readonly standalone?: boolean;
  readonly belowMd?: boolean;
}) {
  const {
    userAgent,
    platform = "",
    maxTouchPoints = 0,
    standalone = false,
    belowMd = false,
  } = opts;
  Object.defineProperty(window.navigator, "userAgent", { configurable: true, value: userAgent });
  Object.defineProperty(window.navigator, "platform", { configurable: true, value: platform });
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    configurable: true,
    value: maxTouchPoints,
  });
  Object.defineProperty(window.navigator, "standalone", { configurable: true, value: standalone });
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches:
        (query === "(display-mode: standalone)" && standalone) ||
        (query === "(max-width: 767px)" && belowMd),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("PWA Install Banner, Guide Sheet & Footer Trigger Accessibility", () => {
  beforeEach(() => {
    pathnameMock.mockReturnValue("/");
    window.localStorage.clear();
    window.sessionStorage.clear();
    mockEnv({
      userAgent:
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36",
      platform: "Linux armv8l",
    });
    resetPwaInstallStoreForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("suppresses auto-banner at t=0, displays after engagement, triggers native install + toast, and persists 7-day dismissal", async () => {
    vi.useFakeTimers();
    const toastSpy = vi.spyOn(toast, "success");
    const firstMount = render(
      <div>
        <main>
          <h1>Marketplace Home</h1>
        </main>
        <PwaInstallBanner />
      </div>
    );

    const promptEvt = createBeforeInstallPromptEvent("accepted");
    act(() => window.dispatchEvent(promptEvt));
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
    act(() => vi.advanceTimersByTime(PWA_ENGAGEMENT_DELAY_MS));
    const installBtn = screen.getByRole("button", { name: /Install App/i });
    expect(screen.getByText(`Install ${brandConfig.shortName}`)).toBeInTheDocument();
    vi.useRealTimers();
    expect(await axe(firstMount.container)).toHaveNoViolations();
    await act(async () => {
      fireEvent.click(installBtn);
      await promptEvt.userChoice;
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(promptEvt.prompt).toHaveBeenCalledTimes(1);
    expect(toastSpy).toHaveBeenCalled();
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
    firstMount.unmount();

    window.sessionStorage.clear();
    resetPwaInstallStoreForTests();
    render(<PwaInstallBanner />);
    act(() => {
      window.dispatchEvent(createBeforeInstallPromptEvent("dismissed"));
      recordPwaPageView("/kitchens");
    });
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(window.localStorage.getItem(PWA_DISMISS_UNTIL_STORAGE_KEY)).toBeTruthy();
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
  });

  it("renders PwaInstallGuideSheet across native, iOS Safari, iOS WebView (Copy Link), and macOS Safari with 0 axe violations", async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextMock },
    });
    const toastSpy = vi.spyOn(toast, "success");

    const nativeRender = render(<PwaInstallBanner />);
    act(() => {
      window.dispatchEvent(createBeforeInstallPromptEvent("dismissed"));
      openInstallGuide();
    });
    expect(screen.getByRole("button", { name: `Install ${brandConfig.name} Now` })).toBeVisible();
    expect(await axe(nativeRender.baseElement)).toHaveNoViolations();
    nativeRender.unmount();

    resetPwaInstallStoreForTests();
    mockEnv({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Version/17.5 Mobile/15E148 Safari/604.1",
      platform: "iPhone",
      maxTouchPoints: 5,
      belowMd: true,
    });
    const iosRender = render(<PwaInstallGuideSheet />);
    act(() => openInstallGuide());
    expect(screen.getByText(/Add to Home Screen/i)).toBeInTheDocument();
    expect(screen.getByText(/Open as Web App/i)).toBeInTheDocument();
    expect(await axe(iosRender.baseElement)).toHaveNoViolations();
    iosRender.unmount();

    resetPwaInstallStoreForTests();
    mockEnv({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Mobile/21F90 Instagram 334.0",
      platform: "iPhone",
      maxTouchPoints: 5,
    });
    const webviewRender = render(<PwaInstallGuideSheet />);
    act(() => openInstallGuide());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy Link for Safari" }));
    });
    expect(writeTextMock).toHaveBeenCalledWith(window.location.href);
    expect(toastSpy).toHaveBeenCalledWith("Link copied — paste in Safari to install.");
    expect(await axe(webviewRender.baseElement)).toHaveNoViolations();
    webviewRender.unmount();

    resetPwaInstallStoreForTests();
    mockEnv({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.5 Safari/605.1.15",
      platform: "MacIntel",
    });
    const macRender = render(<PwaInstallGuideSheet />);
    act(() => openInstallGuide());
    expect(screen.getByText(/Add to Dock/i)).toBeInTheDocument();
    expect(await axe(macRender.baseElement)).toHaveNoViolations();
  });

  it("opens PwaInstallGuideSheet from BrandFooter Install App button and suppresses all install UI when standalone", async () => {
    const { container, baseElement, unmount } = render(
      <div>
        <main>
          <h1>Marketplace</h1>
        </main>
        <BrandFooter />
        <PwaInstallBanner />
      </div>
    );

    const footerBtn = screen.getByRole("button", { name: "Install App" });
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(footerBtn);
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: `Install ${brandConfig.name}` })).toBeVisible();
    });
    expect(await axe(baseElement)).toHaveNoViolations();
    unmount();

    resetPwaInstallStoreForTests();
    mockEnv({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
      standalone: true,
    });
    render(
      <div>
        <BrandFooter />
        <PwaInstallBanner />
      </div>
    );
    act(() => recordPwaPageView("/kitchens"));
    expect(screen.queryByRole("button", { name: "Install App" })).toBeNull();
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
  });
});
