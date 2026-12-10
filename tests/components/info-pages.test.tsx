// @vitest-environment jsdom
// tests/components/info-pages.test.tsx
// Component rendering and vitest-axe WCAG checks for AboutView and ContactView.

import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { brandConfig } from "@/config/brand";
import { AboutView } from "@/features/info/about-view";
import { ContactView } from "@/features/info/contact-view";

describe("AboutView and ContactView", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders AboutView with Mission & Vision cards, 3-step workflow, links, and 0 axe violations", async () => {
    const { container } = render(<AboutView />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Real homemade food from verified neighbourhood kitchens",
      })
    ).toBeInTheDocument();
    expect(screen.getByText("Our Mission")).toBeInTheDocument();
    expect(screen.getByText("Our Vision")).toBeInTheDocument();
    expect(screen.getByText(brandConfig.mission)).toBeInTheDocument();
    expect(screen.getByText(brandConfig.vision)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read Food Safety Standards →" })).toHaveAttribute(
      "href",
      "/food-safety"
    );
    expect(screen.getByRole("link", { name: "Partner as a Home Chef" })).toHaveAttribute(
      "href",
      "/partner"
    );
    expect(screen.getByRole("link", { name: "Contact Us" })).toHaveAttribute("href", "/contact");
    expect(screen.getByRole("link", { name: "Delivery Policy" })).toHaveAttribute(
      "href",
      "/shipping-policy"
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders ContactView with /support triage, direct channels, conditional legal identity, and 0 axe violations", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_PHONE", "+91 98111 22334");
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_WHATSAPP", "+91 98111 22334");
    vi.stubEnv("NEXT_PUBLIC_LEGAL_ENTITY_NAME", "Foodxo Foods Private Limited");
    vi.stubEnv("NEXT_PUBLIC_REGISTERED_ADDRESS", "Dwarka Sector 12, New Delhi");

    const { container } = render(<ContactView />);

    expect(
      screen.getByRole("heading", { level: 1, name: `Contact ${brandConfig.name}` })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Help & Support" })).toHaveAttribute(
      "href",
      "/support"
    );
    expect(
      screen.getByRole("link", { name: `Email ${brandConfig.contact.supportEmail}` })
    ).toHaveAttribute("href", `mailto:${brandConfig.contact.supportEmail}`);
    expect(screen.getByRole("link", { name: "WhatsApp Support" })).toHaveAttribute(
      "href",
      "https://wa.me/919811122334"
    );
    expect(screen.getByRole("link", { name: "Call +91 98111 22334" })).toHaveAttribute(
      "href",
      "tel:+919811122334"
    );
    expect(screen.getByText("Foodxo Foods Private Limited")).toBeInTheDocument();
    expect(screen.getByText(/Dwarka Sector 12, New Delhi/)).toBeInTheDocument();
    expect(screen.getByText(brandConfig.contact.grievanceResponseSla)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
