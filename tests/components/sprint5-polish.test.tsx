// @vitest-environment jsdom
// tests/components/sprint5-polish.test.tsx
// Prompt 24-E Sprint 5 checks: CSS motion keyframes, disclosure choreography, inline link baselines, and meal photography.

import fs from "node:fs";
import path from "node:path";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/image", () => ({
  default: ({ alt, src, className }: { alt: string; src: string; className?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} src={src} className={className} />
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({ auth: { signInWithOAuth: vi.fn() } }),
}));

vi.mock("@/server/actions/auth.actions", () => ({
  signOutAction: vi.fn(),
}));

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui";
import {
  CURATED_DISH_PHOTO_CATALOG,
  CURATED_KITCHEN_PHOTO_CATALOG,
  CURATED_MEAL_PHOTOS,
  resolveDishPhotoUrl,
  resolveKitchenPhotoUrl,
} from "@/config/meal-photos";
import { AuthCardFrame, AuthCardHeader } from "@/features/auth/auth-card-header";
import { CravingChipsRail } from "@/features/discovery/craving-chips-rail";
import { HeaderAccountMenu } from "@/features/navigation/header-account-menu";
import { PartnerGuidelinesStep } from "@/features/partner/partner-guidelines-step";
import { EMPTY_GUIDELINES_CHECKLIST } from "@/features/partner/types";
import { PolicyConsentLinks } from "@/features/policies/policy-consent-links";
import { SupportFaqAccordion } from "@/features/support/support-faq-accordion";

function assertInlineProseLink(link: HTMLElement) {
  expect(link.className).not.toContain("min-h-[var(--control-hit-size)]");
  expect(link.className).not.toContain("min-h-[44px]");
  expect(link.className).not.toContain("inline-flex");
  expect(link).toHaveClass("font-medium", "text-primary", "underline", "underline-offset-4");
}

describe("Prompt 24-E Sprint 5 micro-interactions, typography baselines & meal photography", () => {
  afterEach(() => {
    cleanup();
  });

  it("defines reduced-motion-safe enter/exit keyframes and wires Dialog, Dropdown & Accordion choreography", async () => {
    const cssPath = path.resolve(process.cwd(), "src/app/globals.css");
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toContain("@media (prefers-reduced-motion: no-preference)");
    for (const keyframe of [
      "overlayShow",
      "overlayHide",
      "contentShow",
      "contentHide",
      "dropdownPopIn",
      "dropdownPopOut",
      "accordionSlideDown",
      "accordionSlideUp",
    ]) {
      expect(css).toContain(`@keyframes ${keyframe}`);
    }

    const dialogRender = render(
      <main>
        <h1>Orders</h1>
        <Dialog>
          <DialogTrigger asChild>
            <Button>Inspect Dialog</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Payment Summary</DialogTitle>
              <DialogDescription>Check total and manual UPI reference.</DialogDescription>
            </DialogHeader>
          </DialogContent>
        </Dialog>
      </main>
    );
    fireEvent.click(screen.getByRole("button", { name: "Inspect Dialog" }));
    const dialogEl = screen.getByRole("dialog", { name: "Payment Summary" });
    expect(dialogEl).toHaveClass("dialog-content-motion");
    expect(dialogEl).toHaveAttribute("data-state", "open");
    expect(document.querySelector(".dialog-overlay-motion")).toHaveAttribute("data-state", "open");
    expect(await axe(dialogRender.baseElement)).toHaveNoViolations();
    dialogRender.unmount();

    const menuRender = render(
      <main>
        <h1>Navigation</h1>
        <HeaderAccountMenu isAuthenticated userName="Asha Sharma" roles={["customer"]} />
      </main>
    );
    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    const menuPanel = screen.getByRole("region", { name: "Account navigation menu" });
    expect(menuPanel).toHaveClass("dropdown-enter", "dropdown-motion");
    expect(menuPanel).toHaveAttribute("data-state", "open");
    expect(await axe(menuRender.container)).toHaveNoViolations();
    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    expect(screen.queryByRole("region", { name: "Account navigation menu" })).toBeNull();
    menuRender.unmount();

    const accordionRender = render(
      <main>
        <h1>Kitchen FAQs</h1>
        <h2>Delivery &amp; Packing</h2>
        <Accordion type="single">
          <AccordionItem value="packaging">
            <AccordionTrigger>How are tiffins packed?</AccordionTrigger>
            <AccordionContent>
              Sealed in spill-proof steel and food-grade containers.
            </AccordionContent>
          </AccordionItem>
        </Accordion>
        <SupportFaqAccordion />
      </main>
    );
    const triggerBtn = screen.getByRole("button", { name: "How are tiffins packed?" });
    expect(triggerBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(triggerBtn);
    expect(triggerBtn).toHaveAttribute("aria-expanded", "true");
    const panelRegion = screen.getByRole("region", { name: "How are tiffins packed?" });
    expect(panelRegion).toHaveClass("accordion-content-motion");
    expect(panelRegion).toHaveAttribute("data-state", "open");
    expect(await axe(accordionRender.container)).toHaveNoViolations();
    fireEvent.click(triggerBtn);
    expect(screen.queryByText(/Sealed in spill-proof/)).toBeNull();

    // When CSS motion tokens are active, closing animates out before unmounting.
    document.documentElement.style.setProperty("--ease-standard", "cubic-bezier(0.2, 0, 0, 1)");
    try {
      fireEvent.click(triggerBtn);
      const openRegion = screen.getByRole("region", { name: "How are tiffins packed?" });
      expect(openRegion).toHaveAttribute("data-state", "open");
      fireEvent.click(triggerBtn);
      expect(openRegion).toHaveAttribute("data-state", "closed");
      fireEvent(openRegion, new Event("animationend", { bubbles: true }));
      await waitFor(() => expect(screen.queryByText(/Sealed in spill-proof/)).toBeNull());
    } finally {
      document.documentElement.style.removeProperty("--ease-standard");
    }
  });

  it("keeps inline prose links at normal text line-height while preserving 44px standalone targets", async () => {
    const authRender = render(
      <main>
        <AuthCardFrame>
          <AuthCardHeader title="Sign in" description="Order fresh homemade meals." />
        </AuthCardFrame>
      </main>
    );
    const helpLink = screen.getByRole("link", { name: "Need help?" });
    expect(helpLink.closest("p")).not.toBeNull();
    assertInlineProseLink(helpLink);
    const headerLinks = screen.getAllByRole("link");
    const standaloneHomeLink = headerLinks.find((el) => el.getAttribute("href") === "/");
    expect(standaloneHomeLink).toHaveClass("min-h-[var(--control-hit-size)]");
    expect(await axe(authRender.container)).toHaveNoViolations();
    authRender.unmount();

    const consentRender = render(
      <main>
        <h1>Signup Policies</h1>
        <PolicyConsentLinks prefixText="By continuing, you accept our" />
        <PartnerGuidelinesStep checklist={EMPTY_GUIDELINES_CHECKLIST} onToggle={vi.fn()} />
      </main>
    );
    assertInlineProseLink(screen.getByRole("link", { name: "Terms" }));
    assertInlineProseLink(screen.getByRole("link", { name: "Refund Policy" }));
    assertInlineProseLink(screen.getByRole("link", { name: "Food Safety Standards" }));
    assertInlineProseLink(screen.getByRole("link", { name: "Partner Terms" }));
    expect(await axe(consentRender.container)).toHaveNoViolations();
  });

  it("provides diverse curated Unsplash & local meal fallbacks without repeating craving tiles", async () => {
    expect(new Set(CURATED_DISH_PHOTO_CATALOG).size).toBe(CURATED_DISH_PHOTO_CATALOG.length);
    expect(CURATED_DISH_PHOTO_CATALOG.length).toBeGreaterThanOrEqual(15);
    expect(new Set(CURATED_KITCHEN_PHOTO_CATALOG).size).toBe(CURATED_KITCHEN_PHOTO_CATALOG.length);
    expect(CURATED_KITCHEN_PHOTO_CATALOG.length).toBeGreaterThanOrEqual(12);

    expect(resolveDishPhotoUrl(null, "Deluxe Thali")).toBe(CURATED_MEAL_PHOTOS.homestyleThali);
    expect(resolveDishPhotoUrl(null, "Butter Paneer Masala")).toBe(
      CURATED_MEAL_PHOTOS.butterPaneerMasala
    );
    expect(resolveDishPhotoUrl(null, "Crispy Masala Dosa")).toBe(CURATED_MEAL_PHOTOS.masalaDosa);
    expect(resolveDishPhotoUrl(null, "Steamed Idli Platter")).toBe(CURATED_MEAL_PHOTOS.idliSambar);
    expect(resolveDishPhotoUrl(null, "Executive Tiffin Box")).toBe(
      CURATED_MEAL_PHOTOS.tiffinBoxSpread
    );
    expect(resolveDishPhotoUrl(null, "Warm Gulab Jamun")).toBe(
      CURATED_MEAL_PHOTOS.gulabJamunDessert
    );

    const distinctKitchenPhotos = new Set([
      resolveKitchenPhotoUrl(null, "dakshin-tiffin-house"),
      resolveKitchenPhotoUrl(null, "spice-route-kitchen"),
      resolveKitchenPhotoUrl(null, "annapurna-rasoi"),
      resolveKitchenPhotoUrl(null, "royal-tandoor-home"),
    ]);
    expect(distinctKitchenPhotos.size).toBeGreaterThanOrEqual(3);

    const { container } = render(
      <main>
        <h1>Home</h1>
        <CravingChipsRail />
      </main>
    );
    const railSrcs = Array.from(container.querySelectorAll("img")).map((img) =>
      img.getAttribute("src")
    );
    expect(railSrcs).toHaveLength(8);
    expect(new Set(railSrcs).size).toBe(8);
    expect(await axe(container)).toHaveNoViolations();
  });
});
