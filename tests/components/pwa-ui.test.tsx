// @vitest-environment jsdom
// tests/components/pwa-ui.test.tsx
// Component interaction and vitest-axe WCAG tests for PwaInstallBanner, OfflineRetryButton, and OfflinePage.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
import { OfflineRetryButton } from "@/features/pwa/offline-retry-button";
import { PwaInstallBanner } from "@/features/pwa/pwa-install-banner";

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

describe("PWA Install Banner & Offline Fallback Accessibility", () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
    });
  });

  it("renders PwaInstallBanner on beforeinstallprompt, handles install & dismissal persistence, and passes axe", async () => {
    const firstMount = render(
      <div>
        <main>
          <h1>Marketplace Home</h1>
        </main>
        <PwaInstallBanner />
      </div>
    );

    expect(screen.queryByRole("button", { name: /Install app/i })).toBeNull();

    const promptEvt = createBeforeInstallPromptEvent("accepted");
    act(() => {
      window.dispatchEvent(promptEvt);
    });

    const installBtn = await screen.findByRole("button", { name: /Install app/i });
    expect(screen.getByText(`Install ${brandConfig.shortName}`)).toBeInTheDocument();

    const axeResults = await axe(firstMount.container);
    expect(axeResults).toHaveNoViolations();

    await act(async () => {
      fireEvent.click(installBtn);
      await promptEvt.userChoice;
    });

    expect(promptEvt.prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Install app/i })).toBeNull();
    firstMount.unmount();

    // Dismissal persistence prevents future prompt rendering on fresh mount.
    window.localStorage.clear();
    const { unmount } = render(<PwaInstallBanner />);
    const secondPrompt = createBeforeInstallPromptEvent("dismissed");
    act(() => {
      window.dispatchEvent(secondPrompt);
    });

    const dismissBtn = await screen.findByRole("button", { name: /Dismiss install banner/i });
    fireEvent.click(dismissBtn);
    expect(screen.queryByRole("button", { name: /Dismiss install banner/i })).toBeNull();
    unmount();

    render(<PwaInstallBanner />);
    act(() => {
      window.dispatchEvent(createBeforeInstallPromptEvent("accepted"));
    });
    expect(screen.queryByRole("button", { name: /Install app/i })).toBeNull();
  });

  it("displays iOS Safari installation guidance when standalone is false and passes axe", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    });
    Object.defineProperty(window.navigator, "standalone", {
      configurable: true,
      value: false,
    });

    const { container } = render(
      <div>
        <main>
          <h1>Marketplace Home</h1>
        </main>
        <PwaInstallBanner />
      </div>
    );

    expect(await screen.findByText(/Add to Home Screen/i)).toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("renders OfflinePage and OfflineRetryButton cleanly with zero axe violations", async () => {
    const reloadMock = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, reload: reloadMock },
    });

    const { container } = render(<OfflinePage />);

    expect(screen.getByRole("heading", { level: 1, name: /You're Offline/i })).toBeInTheDocument();
    const retryBtn = screen.getByRole("button", { name: /Try Again/i });
    fireEvent.click(retryBtn);
    expect(reloadMock).toHaveBeenCalledTimes(1);

    const axeResults = await axe(container);
    expect(axeResults).toHaveNoViolations();

    // Standalone retry button sanity.
    const standalone = render(<OfflineRetryButton />);
    expect(standalone.getAllByRole("button", { name: /Try Again/i }).length).toBeGreaterThan(0);
  });
});
