// @vitest-environment jsdom
// tests/components/route-loading-skeletons.test.tsx
// Accessibility, shell-isolation, brand-hygiene, and layout tests for Prompt 22-B loading.tsx skeletons.

import fs from "node:fs";
import path from "node:path";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import AdminCommandCenterLoading from "@/app/admin/loading";
import CheckoutLoading from "@/app/checkout/loading";
import ChefWorkspaceLoading from "@/app/chef/loading";
import KitchenStorefrontLoading from "@/app/kitchens/[slug]/loading";
import CustomerOrdersLoading from "@/app/orders/loading";
import PartnerApplyLoading from "@/app/partner/apply/loading";
import PartnerLoading from "@/app/partner/loading";

const FORBIDDEN_BRAND_LITERALS = [
  "FOODXO",
  "HomePlate",
  "NIVALA",
  "Homemade Food Marketplace",
] as const;

const ROUTE_LOADING_CASES = [
  {
    name: "/kitchens/[slug]/loading.tsx",
    filePath: "src/app/kitchens/[slug]/loading.tsx",
    Component: KitchenStorefrontLoading,
    label: "Loading kitchen storefront",
    wrapsMain: true,
  },
  {
    name: "/orders/loading.tsx",
    filePath: "src/app/orders/loading.tsx",
    Component: CustomerOrdersLoading,
    label: "Loading your orders",
    wrapsMain: true,
  },
  {
    name: "/chef/loading.tsx",
    filePath: "src/app/chef/loading.tsx",
    Component: ChefWorkspaceLoading,
    label: "Loading chef workspace",
    wrapsMain: false,
  },
  {
    name: "/admin/loading.tsx",
    filePath: "src/app/admin/loading.tsx",
    Component: AdminCommandCenterLoading,
    label: "Loading admin command center",
    wrapsMain: false,
  },
  {
    name: "/checkout/loading.tsx",
    filePath: "src/app/checkout/loading.tsx",
    Component: CheckoutLoading,
    label: "Loading checkout",
    wrapsMain: true,
  },
  {
    name: "/partner/loading.tsx",
    filePath: "src/app/partner/loading.tsx",
    Component: PartnerLoading,
    label: "Loading partner chef overview",
    wrapsMain: true,
  },
  {
    name: "/partner/apply/loading.tsx",
    filePath: "src/app/partner/apply/loading.tsx",
    Component: PartnerApplyLoading,
    label: "Loading chef onboarding application",
    wrapsMain: true,
  },
] as const;

describe("Prompt 22-B Route Loading Skeletons", () => {
  it.each(ROUTE_LOADING_CASES)(
    "$name renders role='status', aria-busy='true', sr-only label, zero hardcoded brand strings, and 0 axe violations",
    async ({ filePath, Component, label, wrapsMain }) => {
      const source = fs.readFileSync(path.resolve(filePath), "utf8");
      for (const literal of FORBIDDEN_BRAND_LITERALS) {
        expect(source.toLowerCase()).not.toContain(literal.toLowerCase());
      }
      expect(source).not.toMatch(/["']use client["']/);

      const { container } = render(
        wrapsMain ? (
          <Component />
        ) : (
          <main>
            <Component />
          </main>
        )
      );

      const status = screen.getByRole("status", { name: label });
      expect(status).toHaveAttribute("aria-busy", "true");
      expect(container.querySelector(".sr-only")).toHaveTextContent(label);

      if (wrapsMain) {
        expect(container.querySelectorAll("main")).toHaveLength(1);
      } else {
        // Portal routes already mount PortalShell (<header>/<nav>/<aside>/<main>) in layout.tsx.
        expect(status.tagName).toBe("SECTION");
        expect(status.querySelector("main, header, nav, aside")).toBeNull();
      }

      expect(await axe(container)).toHaveNoViolations();
    }
  );

  it("matches ScheduleDishCard 108x108 geometry on /kitchens/[slug] and 44px/48px touch placeholders across routes", () => {
    const storefront = render(<KitchenStorefrontLoading />);
    expect(storefront.container.querySelector(".lg\\:grid-cols-12")).not.toBeNull();
    expect(storefront.container.querySelectorAll(".h-\\[108px\\].w-\\[108px\\]")).toHaveLength(4);
    expect(storefront.container.querySelector(".overflow-hidden")).not.toBeNull();
    storefront.unmount();

    const orders = render(<CustomerOrdersLoading />);
    expect(orders.container.querySelectorAll(".h-11")).toHaveLength(8);
    orders.unmount();

    const chef = render(<ChefWorkspaceLoading />);
    expect(chef.container.querySelector(".grid-cols-2.lg\\:grid-cols-4")).not.toBeNull();
    expect(chef.container.querySelectorAll(".h-12").length).toBeGreaterThanOrEqual(4);
    chef.unmount();

    const admin = render(<AdminCommandCenterLoading />);
    expect(admin.container.querySelector(".grid-cols-2.lg\\:grid-cols-4")).not.toBeNull();
    expect(admin.container.querySelectorAll(".h-11").length).toBeGreaterThanOrEqual(12);
    admin.unmount();
  });
});
