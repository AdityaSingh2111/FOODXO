// @vitest-environment jsdom
// tests/components/seo-batch4-trust.test.tsx
// Verifies 1:1 BreadcrumbList + FAQPage JSON-LD parity, E-E-A-T copy, and 0 axe violations on /partner and /food-safety.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("@/features/navigation/with-marketplace-shell", () => ({
  AuthenticatedMarketplaceShell: ({ children }: { children: unknown }) => (
    <main>{children as string}</main>
  ),
}));

import FoodSafetyPage from "@/app/food-safety/page";
import PartnerLandingPage from "@/app/partner/page";
import { FOOD_SAFETY_FAQS, PARTNER_FAQS } from "@/lib/seo/trust-faqs";

function parseJsonLdScripts(container: HTMLElement): Record<string, unknown>[] {
  const scripts = [...container.querySelectorAll('script[type="application/ld+json"]')];
  return scripts.map((el) => JSON.parse(el.textContent || "{}") as Record<string, unknown>);
}

describe("Batch SEO-4 /partner and /food-safety E-E-A-T, FAQs, and JSON-LD parity", () => {
  afterEach(cleanup);

  it("renders /partner with natural recruitment terms, breadcrumbs, Chef Partner FAQs, matching JSON-LD, and 0 axe violations", async () => {
    const ui = await PartnerLandingPage();
    const { container } = render(ui);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Sell homemade food from home/i,
      })
    ).toBeVisible();
    expect(screen.getAllByText(/home tiffin business registration/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/FSSAI home chef onboarding/i).length).toBeGreaterThan(0);

    const breadcrumbNav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(breadcrumbNav).toHaveTextContent("Home");
    expect(breadcrumbNav).toHaveTextContent("Partner as a Home Chef");

    expect(screen.getByRole("heading", { level: 2, name: "Chef Partner FAQs" })).toBeVisible();
    for (const faq of PARTNER_FAQS) {
      expect(screen.getByRole("heading", { level: 3, name: faq.question })).toBeVisible();
      expect(screen.getByText(faq.answerText)).toBeVisible();
    }

    const schemas = parseJsonLdScripts(container);
    const breadcrumbSchema = schemas.find((s) => s["@type"] === "BreadcrumbList");
    const faqSchema = schemas.find((s) => s["@type"] === "FAQPage");
    expect(breadcrumbSchema?.["itemListElement"]).toHaveLength(2);
    expect(faqSchema?.["mainEntity"]).toHaveLength(PARTNER_FAQS.length);

    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders /food-safety with breadcrumbs, Food Safety & Hygiene FAQs, matching JSON-LD, and 0 axe violations", async () => {
    const ui = await FoodSafetyPage();
    const { container } = render(ui);

    const breadcrumbNav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(breadcrumbNav).toHaveTextContent("Home");
    expect(breadcrumbNav).toHaveTextContent("Food Safety");

    expect(
      screen.getByRole("heading", { level: 2, name: /Food Safety & Hygiene FAQs/i })
    ).toBeVisible();
    for (const faq of FOOD_SAFETY_FAQS) {
      expect(screen.getByRole("heading", { level: 3, name: faq.question })).toBeVisible();
      expect(screen.getByText(faq.answerText)).toBeVisible();
    }

    const schemas = parseJsonLdScripts(container);
    const breadcrumbSchema = schemas.find((s) => s["@type"] === "BreadcrumbList");
    const faqSchema = schemas.find((s) => s["@type"] === "FAQPage");
    expect(breadcrumbSchema?.["itemListElement"]).toHaveLength(2);
    expect(faqSchema?.["mainEntity"]).toHaveLength(FOOD_SAFETY_FAQS.length);

    expect(await axe(container)).toHaveNoViolations();
  });
});
