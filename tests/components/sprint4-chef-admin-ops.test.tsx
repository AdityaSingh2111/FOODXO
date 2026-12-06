// @vitest-environment jsdom
// tests/components/sprint4-chef-admin-ops.test.tsx
// Component + axe tests covering Sprint 4 ChefOrderTicket, IST prep default, Admin mobile More nav, and readable RuntimeConfigManager.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/server/actions/catalog.actions", () => ({
  toggleKitchenAcceptingOrdersAction: vi.fn(),
  upsertMenuItemAction: vi.fn(),
}));
vi.mock("@/server/actions/partner.actions", () => ({
  markSubscriptionMealDeliveredAction: vi.fn(),
}));
vi.mock("@/server/actions/admin-config.actions", () => ({ updateRuntimeConfigAction: vi.fn() }));
vi.mock("@/server/actions/admin-ops.actions", () => ({ retryFailedOutboxItemAction: vi.fn() }));

import { NavigationShell } from "@/components/ui/navigation-shell";
import { AdminOpsOverview } from "@/features/admin/admin-ops-overview";
import { ManualUpiCard } from "@/features/admin/manual-upi-card";
import { RuntimeConfigManager } from "@/features/admin/runtime-config-manager";
import { ChefMenuManager } from "@/features/chef/chef-menu-manager";
import { ChefOrderTicket } from "@/features/chef/chef-order-ticket";
import { resolveDefaultPrepSlot } from "@/features/chef/daily-prep-sheet";
import { KitchenStatusCard } from "@/features/chef/kitchen-status-card";

describe("Prompt 24-D Sprint 4 Kitchen-First Chef & Scannable Admin Ops", () => {
  it("renders ChefOrderTicket with customer area, dish quantities, 48px CTA, and resolves IST prep slot by hour", async () => {
    const onTransition = vi.fn();
    const { container } = render(
      <div className="space-y-4">
        <ChefOrderTicket
          id="11111111-1111-4111-8111-111111111111"
          orderNumber="ORD-2026-0901"
          status="placed"
          totalPaise={34000}
          createdAt="2026-12-01T05:00:00.000Z"
          slotWindowLabel="lunch · 12:30 PM – 1:30 PM"
          customerName="Priya Nair"
          deliveryArea="14B Block C · 110017"
          items={[
            { name: "Dal Tadka", quantity: 2 },
            { name: "Phulka Roti", quantity: 4 },
          ]}
          isBusy={false}
          onTransition={onTransition}
          onOpenReject={vi.fn()}
        />
        <KitchenStatusCard
          displayName="Meenakshi Rasoi"
          slug="meenakshi-rasoi"
          approvalStatus="approved"
          fssaiNumber="13326011000421"
          initialAcceptingOrders
          activeSchedulesCount={2}
          pendingPlacedOrdersCount={1}
        />
        <ChefMenuManager
          initialItems={[
            {
              id: "dish-1",
              name: "Rajma Bowl",
              description: "Comforting home-style rajma",
              portionDescription: "450g",
              category: "lunch",
              dietaryType: "veg",
              allergenTags: [],
              basePricePaise: 18000,
              packagingFeePaise: 1000,
              photoUrl: null,
              isActive: true,
            },
          ]}
        />
      </div>
    );

    expect(screen.getByText("ORD-2026-0901")).toBeInTheDocument();
    expect(screen.getByText(/lunch · 12:30 PM – 1:30 PM/i)).toBeInTheDocument();
    expect(screen.getByText("Priya Nair")).toBeInTheDocument();
    expect(screen.getByText("14B Block C · 110017")).toBeInTheDocument();
    expect(screen.getByText("2 ×")).toBeInTheDocument();
    expect(screen.getByText("Dal Tadka")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept Order" })).toHaveClass("min-h-[48px]");
    expect(screen.getByRole("link", { name: "Open Daily Prep Sheet" })).toHaveAttribute(
      "href",
      "/chef/prep"
    );
    const dishImg = screen.getByRole("img", { name: "Rajma Bowl" });
    expect(dishImg).toBeInTheDocument();
    fireEvent.error(dishImg);
    expect(screen.getByTestId("food-image-fallback")).toBeInTheDocument();

    expect(resolveDefaultPrepSlot(new Date("2026-12-01T03:30:00.000Z"))).toBe("breakfast"); // 09:00 IST
    expect(resolveDefaultPrepSlot(new Date("2026-12-01T07:30:00.000Z"))).toBe("lunch"); // 13:00 IST
    expect(resolveDefaultPrepSlot(new Date("2026-12-01T13:30:00.000Z"))).toBe("dinner"); // 19:00 IST
    expect(await axe(container)).toHaveNoViolations();
  });

  it("caps Admin mobile bottom bar at 4 tabs + More sheet and formats RuntimeConfigManager cleanly", async () => {
    const adminNav = [
      { id: "ov", label: "Overview", href: "/admin", icon: <span>O</span>, isActive: true },
      { id: "pay", label: "Payments", href: "/admin/payments", icon: <span>P</span> },
      { id: "par", label: "Partners", href: "/admin/partners", icon: <span>K</span> },
      { id: "ref", label: "Refunds", href: "/admin/refunds", icon: <span>R</span> },
      { id: "dem", label: "Demand", href: "/admin/demand", icon: <span>D</span> },
      { id: "cfg", label: "Config", href: "/admin/config", icon: <span>C</span> },
    ];

    const { baseElement } = render(
      <NavigationShell navItems={adminNav} navAriaLabel="Admin navigation">
        <AdminOpsOverview
          summary={{
            todayIst: "2026-12-01",
            activeSubscriptions: 3,
            todayMealsScheduled: 5,
            todayMealsDelivered: 2,
            todayMealsSkipped: 1,
            todaySingleOrders: 4,
            pendingOrderUtrs: 2,
            pendingSubscriptionUtrs: 1,
            pendingPaymentsTotal: 3,
            pendingPartnerApplications: 2,
            pendingRefunds: 1,
            totalDemandPings: 4,
            hasActionNeeded: true,
          }}
        />
        <ManualUpiCard
          payment={{
            id: "pay-1",
            orderId: "ord-1",
            orderNumber: "ORD-2026-0301",
            amountPaise: 42000,
            status: "submitted",
            submittedUtr: "412345678901",
            utrSubmittedAt: "2026-12-01T05:10:00.000Z",
          }}
          copied={false}
          onCopyUtr={vi.fn()}
          onVerify={vi.fn()}
          onReject={vi.fn()}
        />
        <RuntimeConfigManager
          initialConfigs={[
            {
              key: "commissionBps",
              value: 1500,
              isPublic: false,
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
            {
              key: "deliveryFeePaise",
              value: 4000,
              isPublic: true,
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
            {
              key: "customerCancelCutoffMinutes",
              value: 180,
              isPublic: true,
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
            {
              key: "customerCancelBeforeAccept",
              value: true,
              isPublic: true,
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
          ]}
        />
      </NavigationShell>
    );

    const mobileBar = screen.getByRole("navigation", { name: "Admin navigation bottom bar" });
    expect(mobileBar).toHaveTextContent("Overview");
    expect(mobileBar).toHaveTextContent("More");
    expect(mobileBar).not.toHaveTextContent("Config");

    expect(screen.getByText("Platform Commission Rate")).toBeInTheDocument();
    expect(screen.getByText("15%")).toBeInTheDocument();
    expect(screen.getByText("₹40")).toBeInTheDocument();
    expect(screen.getByText("180 mins")).toBeInTheDocument();
    expect(screen.getByText("Enabled")).toBeInTheDocument();
    expect(screen.queryByText("1500")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(
      await screen.findByRole("navigation", { name: "Admin navigation overflow" })
    ).toHaveTextContent("Config");
    expect(await axe(baseElement)).toHaveNoViolations();
  });
});
