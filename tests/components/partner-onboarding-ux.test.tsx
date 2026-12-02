// @vitest-environment jsdom
// tests/components/partner-onboarding-ux.test.tsx
// Component & vitest-axe tests for Prompt 26-A PendingActionLink feedback and /partner CTA declutter.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { useLinkStatusMock } = vi.hoisted(() => ({
  useLinkStatusMock: vi.fn(() => ({ pending: false })),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useLinkStatus: useLinkStatusMock,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/partner",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/features/navigation/with-marketplace-shell", () => ({
  AuthenticatedMarketplaceShell: ({
    children,
    mobileHeader,
  }: {
    children: React.ReactNode;
    mobileHeader?: { rightSlot?: React.ReactNode };
  }) => (
    <div>
      {mobileHeader ? (
        <div
          data-testid="mock-mobile-header"
          data-has-right-slot={String(Boolean(mobileHeader.rightSlot))}
        >
          {mobileHeader.rightSlot}
        </div>
      ) : null}
      <main>{children}</main>
    </div>
  ),
}));

vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

import PartnerLandingPage from "@/app/partner/page";
import { BrandFooter } from "@/components/brand/brand-footer";
import { PendingActionLink } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { CompactMobileHeader } from "@/features/navigation/compact-mobile-header";
import { MobileAccountSheet } from "@/features/navigation/mobile-account-sheet";

describe("Prompt 26-A Instant Link Feedback & /partner CTA Declutter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useLinkStatusMock.mockReturnValue({ pending: false });
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn(() => ({
        matches: true,
        media: "",
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(() => true),
      })),
    });
  });

  afterEach(cleanup);

  it("wires PendingActionLink pending state and click-lock on CompactMobileHeader Back, BrandFooter, and main Apply CTA", async () => {
    const renderHarness = () => (
      <div>
        <CompactMobileHeader
          mode="transactional"
          isAuthenticated
          config={{
            title: "Chef Application",
            backHref: "/partner",
            backLabel: "Back to partner overview",
            showAccount: false,
          }}
        />
        <main>
          <h1>Chef Application</h1>
          <PendingActionLink href="/partner/apply">Apply as a Home Chef</PendingActionLink>
        </main>
        <BrandFooter hasBottomNav={false} />
      </div>
    );
    const { container, rerender } = render(renderHarness());

    const backLink = screen.getByRole("link", { name: "Back to partner overview" });
    const applyLink = screen.getByRole("link", { name: "Apply as a Home Chef" });
    const footerLink = screen.getByRole("link", { name: `Cook with ${brandConfig.name}` });
    expect(backLink).not.toHaveAttribute("aria-busy");
    expect(await axe(container)).toHaveNoViolations();

    useLinkStatusMock.mockReturnValue({ pending: true });
    rerender(renderHarness());

    for (const pendingEl of [backLink, applyLink, footerLink]) {
      expect(pendingEl).toHaveAttribute("aria-busy", "true");
      expect(pendingEl).toHaveClass("opacity-80", "pointer-events-none");
    }
    const duplicateClick = new MouseEvent("click", { bubbles: true, cancelable: true });
    fireEvent(backLink, duplicateClick);
    expect(duplicateClick.defaultPrevented).toBe(true);
    expect(screen.getAllByRole("status", { name: "Navigating" })).toHaveLength(3);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("wires PendingActionLink on MobileAccountSheet Apply as a Home Chef CTA for non-chef visitors", async () => {
    const renderSheet = (roles: readonly ("customer" | "chef")[] = []) => (
      <MobileAccountSheet
        open
        onOpenChange={vi.fn()}
        isAuthenticated={roles.length > 0}
        roles={roles}
      />
    );
    const { baseElement, rerender } = render(renderSheet(["customer"]));

    const sheetApply = screen.getByRole("link", { name: "Apply as a Home Chef" });
    expect(sheetApply).toHaveAttribute("href", "/partner");
    expect(await axe(baseElement)).toHaveNoViolations();

    useLinkStatusMock.mockReturnValue({ pending: true });
    rerender(renderSheet(["customer"]));
    expect(sheetApply).toHaveAttribute("aria-busy", "true");
    expect(sheetApply).toHaveClass("opacity-80", "pointer-events-none");
    expect(screen.getByRole("status", { name: "Navigating" })).toBeInTheDocument();

    rerender(renderSheet(["customer", "chef"]));
    expect(screen.queryByRole("link", { name: /Apply as a Home Chef/i })).toBeNull();
  });

  it("removes duplicate header Apply button on /partner while keeping hero and closing CTAs", async () => {
    const ui = await PartnerLandingPage();
    const { container } = render(ui);

    expect(screen.getByTestId("mock-mobile-header")).toHaveAttribute(
      "data-has-right-slot",
      "false"
    );
    expect(screen.queryByRole("link", { name: "Apply" })).toBeNull();
    expect(screen.getAllByRole("link", { name: "Apply as a Home Chef" })).toHaveLength(1);
    const applyHrefLinks = screen
      .getAllByRole("link")
      .filter((el) => el.getAttribute("href") === "/partner/apply");
    expect(applyHrefLinks).toHaveLength(2);
    expect(await axe(container)).toHaveNoViolations();
  });
});
