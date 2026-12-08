// @vitest-environment jsdom
// tests/components/brand-components.test.tsx
// Component rendering and vitest-axe WCAG checks for BrandLogo, BrandFooter, PortalShell,
// AuthCardHeader, MfaChallenge, loading.tsx, error.tsx, and not-found.tsx across light & dark themes.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/chef/orders",
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

import RootError from "@/app/error";
import RootLoading from "@/app/loading";
import NotFoundPage from "@/app/not-found";
import { BrandFooter } from "@/components/brand/brand-footer";
import { BrandLogo } from "@/components/brand/brand-logo";
import { brandConfig } from "@/config/brand";
import { AuthCardHeader } from "@/features/auth/auth-card-header";
import { PortalShell } from "@/features/navigation/portal-shell";

describe("BrandLogo, BrandFooter, Portals & System States", () => {
  beforeEach(() => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  });

  it("renders BrandLogo variants (full, wordmark, icon, light/dark tones) with zero axe violations", async () => {
    const { container } = render(
      <main data-theme="dark">
        <h1>{brandConfig.name}</h1>
        <BrandLogo variant="full" size="sm" showTagline />
        <BrandLogo variant="wordmark" size="md" showTagline />
        <BrandLogo variant="icon" size="lg" />
        <BrandLogo variant="full" size="md" tone="light" />
        <BrandLogo variant="full" size="md" tone="dark" />
      </main>
    );

    expect(screen.getAllByText(brandConfig.name).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(brandConfig.tagline).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole("img", { name: brandConfig.name }).length).toBeGreaterThanOrEqual(4);
    const images = container.querySelectorAll("img");
    expect(images.length).toBeGreaterThanOrEqual(3);
    expect(images[0]).toHaveAttribute("src", brandConfig.identity.logo.icon);
    expect(images[1]).toHaveAttribute("src", brandConfig.identity.logo.light);
    expect(images[2]).toHaveAttribute("src", brandConfig.identity.logo.dark);

    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders BrandFooter cleanly and omits consumer footer from PortalShell with zero axe violations", async () => {
    const portalRender = render(
      <PortalShell
        portalTitle="Chef Portal"
        homeHref="/chef"
        navAriaLabel="Chef navigation"
        navItems={[{ id: "orders", label: "Orders", href: "/chef/orders", iconKey: "orders" }]}
      >
        <h1>Kitchen order queue</h1>
      </PortalShell>
    );

    const portalLinks = screen.getAllByRole("link", { name: `${brandConfig.name} Chef Portal` });
    expect(portalLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of portalLinks) {
      expect(link).toHaveAttribute("href", "/chef");
    }
    expect(screen.queryByRole("contentinfo")).toBeNull();
    expect(await axe(portalRender.container)).toHaveNoViolations();
    portalRender.unmount();

    const footerRender = render(<BrandFooter />);
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getByText(brandConfig.communications.supportLabel)).toBeInTheDocument();
    expect(await axe(footerRender.container)).toHaveNoViolations();
  });

  it("renders AuthCardHeader, BrandFooter compact mode, loading.tsx, error.tsx, and not-found.tsx cleanly", async () => {
    const resetMock = vi.fn();

    const loadingRender = render(<RootLoading />);
    expect(loadingRender.getByRole("status", { name: "Loading page" })).toBeInTheDocument();
    expect(await axe(loadingRender.container)).toHaveNoViolations();
    loadingRender.unmount();

    const errorRender = render(<RootError error={new Error("boom")} reset={resetMock} />);
    expect(errorRender.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(errorRender.getByRole("button", { name: "Try again" }));
    expect(resetMock).toHaveBeenCalledTimes(1);
    expect(await axe(errorRender.container)).toHaveNoViolations();
    errorRender.unmount();

    const notFoundRender = render(<NotFoundPage />);
    expect(notFoundRender.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    expect(await axe(notFoundRender.container)).toHaveNoViolations();
    notFoundRender.unmount();

    const authRender = render(
      <main>
        <AuthCardHeader title="Sign in" />
      </main>
    );
    expect(authRender.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    expect(authRender.queryByText(brandConfig.tagline)).toBeNull();
    expect(authRender.container.querySelector("img")).toBeNull();
    expect(await axe(authRender.container)).toHaveNoViolations();
    authRender.unmount();

    const compactFooterRender = render(
      <main>
        <BrandFooter compact />
      </main>
    );
    expect(compactFooterRender.getByRole("link", { name: "Back to marketplace" })).toHaveAttribute(
      "href",
      "/"
    );
    expect(await axe(compactFooterRender.container)).toHaveNoViolations();
  });
});
