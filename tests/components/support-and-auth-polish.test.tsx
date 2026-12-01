// @vitest-environment jsdom
// tests/components/support-and-auth-polish.test.tsx
// Component interaction and vitest-axe WCAG tests for SupportHubView, SupportFaqAccordion,
// SupportLoading, navigation Help & Support links, and AuthBackButton.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, backMock, pathnameMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  backMock: vi.fn(),
  pathnameMock: vi.fn(() => "/kitchens"),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: pathnameMock,
  useRouter: () => ({
    push: pushMock,
    refresh: vi.fn(),
    replace: vi.fn(),
    back: backMock,
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

import SupportLoading from "@/app/support/loading";
import { BrandFooter } from "@/components/brand/brand-footer";
import { brandConfig } from "@/config/brand";
import { GOVERNANCE_POLICY_CONSTANTS, SLOT_GOVERNANCE_RULES } from "@/config/policies";
import { AuthBackButton } from "@/features/auth/auth-back-button";
import { HeaderAccountMenu } from "@/features/navigation/header-account-menu";
import { MobileBottomNav } from "@/features/navigation/mobile-bottom-nav";
import { SupportFaqAccordion } from "@/features/support/support-faq-accordion";
import { SupportHubView } from "@/features/support/support-hub-view";

function mockMatchMedia(): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    })),
  });
}

describe("Prompt 17-C Support Hub, Navigation Links & AuthBackButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMatchMedia();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    cleanup();
  });

  it("renders SupportHubView quick-help routing cards, fallback contact strip, and passes axe", async () => {
    const { container } = render(
      <main>
        <SupportHubView />
      </main>
    );

    expect(screen.getByRole("heading", { level: 1, name: "Help & Support Hub" })).toBeVisible();
    expect(screen.getByText(brandConfig.communications.supportHours)).toBeVisible();
    expect(screen.getByRole("link", { name: "View your orders" })).toHaveAttribute(
      "href",
      "/orders"
    );
    expect(screen.getByRole("link", { name: "Manage My Tiffins" })).toHaveAttribute(
      "href",
      "/subscriptions"
    );
    expect(screen.getByRole("link", { name: "Partner with us" })).toHaveAttribute(
      "href",
      "/partner"
    );
    expect(screen.getByRole("link", { name: "Food safety" })).toHaveAttribute(
      "href",
      "/food-safety"
    );
    expect(screen.getAllByRole("link", { name: "Refund policy" })).toHaveLength(2);
    expect(screen.getByText(/Email our support desk and we will respond/i)).toBeVisible();
    expect(screen.queryByText(/local environment/i)).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders configured email, WhatsApp, and tel support channels without local fallback", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_EMAIL", "care@example.test");
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_PHONE", "+91 98765 43210");
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_WHATSAPP", "+91 98765 43210");

    const { container } = render(
      <main>
        <SupportHubView />
      </main>
    );

    expect(screen.getByRole("link", { name: /Email care@example\.test/i })).toHaveAttribute(
      "href",
      "mailto:care@example.test"
    );
    expect(screen.getByRole("link", { name: "WhatsApp Support" })).toHaveAttribute(
      "href",
      "https://wa.me/919876543210"
    );
    expect(screen.getByRole("link", { name: /Call \+91 98765 43210/i })).toHaveAttribute(
      "href",
      "tel:+919876543210"
    );
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("expands and collapses SupportFaqAccordion with live policies.ts constants and 0 axe violations", async () => {
    const { container } = render(
      <main>
        <h1>Support</h1>
        <h2>Frequently Asked Questions</h2>
        <SupportFaqAccordion />
      </main>
    );

    const cutoffBtn = screen.getByRole("button", { name: /IST cut-off times/i });
    expect(cutoffBtn).toHaveAttribute("aria-expanded", "false");
    const controlsId = cutoffBtn.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();

    fireEvent.click(cutoffBtn);
    expect(cutoffBtn).toHaveAttribute("aria-expanded", "true");
    for (const rule of SLOT_GOVERNANCE_RULES) {
      expect(screen.getByText(rule.skipCutoffIst)).toBeVisible();
    }

    const skipsBtn = screen.getByRole("button", { name: /tiffin skips and rollovers/i });
    fireEvent.click(skipsBtn);
    expect(cutoffBtn).toHaveAttribute("aria-expanded", "false");
    expect(skipsBtn).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByText(new RegExp(`${GOVERNANCE_POLICY_CONSTANTS.defaultMaxSkips} skip rollovers`))
    ).toBeVisible();

    const upiBtn = screen.getByRole("button", { name: /UPI payment verification and refunds/i });
    fireEvent.click(upiBtn);
    expect(screen.getByText(GOVERNANCE_POLICY_CONSTANTS.upiRefundSlaBusinessDays)).toBeVisible();

    const waitBtn = screen.getByRole("button", { name: /delivery partner wait/i });
    fireEvent.click(waitBtn);
    expect(
      screen.getByText(new RegExp(`${GOVERNANCE_POLICY_CONSTANTS.riderWaitCapMinutes} minutes`))
    ).toBeVisible();

    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(waitBtn);
    expect(waitBtn).toHaveAttribute("aria-expanded", "false");
  });

  it("wires Help & Support (/support) in BrandFooter, HeaderAccountMenu, MobileBottomNav, and SupportLoading", async () => {
    const footerRender = render(<BrandFooter />);
    expect(footerRender.getByRole("link", { name: "Help & Support" })).toHaveAttribute(
      "href",
      "/support"
    );
    expect(await axe(footerRender.container)).toHaveNoViolations();
    footerRender.unmount();

    const menuRender = render(
      <HeaderAccountMenu
        isAuthenticated
        userName="Aarav Customer"
        userEmail="customer@example.test"
        roles={["customer"]}
      />
    );
    fireEvent.click(menuRender.getByRole("button", { name: "Open account menu" }));
    expect(menuRender.getByText("Aarav Customer")).toBeInTheDocument();
    expect(menuRender.getByText("customer@example.test")).toBeInTheDocument();
    expect(menuRender.getByRole("link", { name: "Help & Support" })).toHaveAttribute(
      "href",
      "/support"
    );
    expect(await axe(menuRender.container)).toHaveNoViolations();
    menuRender.unmount();

    const fallbackMenuRender = render(
      <HeaderAccountMenu isAuthenticated userEmail="only.email@example.test" roles={["customer"]} />
    );
    fireEvent.click(fallbackMenuRender.getByRole("button", { name: "Open account menu" }));
    expect(fallbackMenuRender.getByText("only.email@example.test")).toBeInTheDocument();
    expect(await axe(fallbackMenuRender.container)).toHaveNoViolations();
    fallbackMenuRender.unmount();

    const navRender = render(
      <MobileBottomNav
        isAuthenticated
        userName="Aarav Customer"
        userEmail="customer@example.test"
        roles={["customer"]}
      />
    );
    fireEvent.click(navRender.getByRole("button", { name: "Account" }));
    expect(await navRender.findByText("Aarav Customer")).toBeInTheDocument();
    expect(await navRender.findByRole("link", { name: "Help & Support" })).toHaveAttribute(
      "href",
      "/support"
    );
    expect(await axe(navRender.baseElement)).toHaveNoViolations();
    navRender.unmount();

    const loadingRender = render(<SupportLoading />);
    expect(loadingRender.getByRole("status", { name: "Loading support hub" })).toBeInTheDocument();
    expect(await axe(loadingRender.container)).toHaveNoViolations();
  });

  it("AuthBackButton uses fallbackHref without same-origin history and router.back() with same-origin referrer", async () => {
    Object.defineProperty(window.history, "length", { configurable: true, value: 1 });
    Object.defineProperty(document, "referrer", { configurable: true, value: "" });

    const { container, rerender } = render(<AuthBackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(pushMock).toHaveBeenLastCalledWith("/");
    expect(backMock).not.toHaveBeenCalled();

    Object.defineProperty(window.history, "length", { configurable: true, value: 3 });
    Object.defineProperty(document, "referrer", {
      configurable: true,
      value: "https://evil.example/phish",
    });
    rerender(<AuthBackButton fallbackHref="/kitchens" />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(pushMock).toHaveBeenLastCalledWith("/kitchens");
    expect(backMock).not.toHaveBeenCalled();

    Object.defineProperty(document, "referrer", {
      configurable: true,
      value: `${window.location.origin}/kitchens`,
    });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(backMock).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("AuthBackButton uses fallbackHref when preferFallback is true or referrer is a protected/auth route", () => {
    Object.defineProperty(window.history, "length", { configurable: true, value: 4 });

    for (const protectedPath of [
      "/admin",
      "/admin/payments",
      "/chef/orders",
      "/auth/mfa",
      "/orders/ord-1",
    ]) {
      Object.defineProperty(document, "referrer", {
        configurable: true,
        value: `${window.location.origin}${protectedPath}`,
      });
      const { unmount } = render(<AuthBackButton />);
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(pushMock).toHaveBeenLastCalledWith("/");
      expect(backMock).not.toHaveBeenCalled();
      unmount();
    }

    Object.defineProperty(document, "referrer", {
      configurable: true,
      value: `${window.location.origin}/kitchens`,
    });
    render(<AuthBackButton preferFallback />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(pushMock).toHaveBeenLastCalledWith("/");
    expect(backMock).not.toHaveBeenCalled();
  });
});
