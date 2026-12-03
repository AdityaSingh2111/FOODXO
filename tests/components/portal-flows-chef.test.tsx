// @vitest-environment jsdom
// tests/components/portal-flows-chef.test.tsx
// Component interaction, Server Action wiring, and WCAG axe tests for Chef portal workflows.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { refreshMock, upsertMenuItemActionMock, transitionOrderStatusActionMock } = vi.hoisted(
  () => ({
    refreshMock: vi.fn(),
    upsertMenuItemActionMock: vi.fn(),
    transitionOrderStatusActionMock: vi.fn(),
  })
);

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
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/server/actions/catalog.actions", () => ({
  upsertMenuItemAction: upsertMenuItemActionMock,
  publishScheduleAction: vi.fn(),
  toggleKitchenAcceptingOrdersAction: vi.fn(),
}));

vi.mock("@/server/actions/orders.actions", () => ({
  transitionOrderStatusAction: transitionOrderStatusActionMock,
}));

import { ChefMenuManager } from "@/features/chef/chef-menu-manager";
import { ChefOrderQueue } from "@/features/chef/chef-order-queue";

function installDomEnvMocks(): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string): MediaQueryList => ({
      matches: false,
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

const ORDER_ID_1 = "11111111-1111-4111-8111-111111111111";
const ORDER_ID_2 = "22222222-2222-4222-8222-222222222222";

describe("Prompt 09 Chef Operational Portals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installDomEnvMocks();
  });

  describe("ChefMenuManager and ChefOrderQueue", () => {
    it("creates a menu item with integer paise conversion and passes axe", async () => {
      upsertMenuItemActionMock.mockResolvedValue({
        ok: true,
        data: {
          id: "menu-item-new",
          kitchen_id: "k1",
          name: "Aloo Paratha Platter",
          description: "Two whole-wheat stuffed parathas with curd and pickle",
          portion_description: "2 pieces + curd",
          category: "lunch",
          dietary_type: "veg",
          allergen_tags: ["gluten", "dairy"],
          base_price_paise: 19500,
          packaging_fee_paise: 1500,
          photo_url: null,
          is_active: true,
          created_at: "2026-11-29T00:00:00.000Z",
          updated_at: "2026-11-29T00:00:00.000Z",
        },
      });

      const { container } = render(<ChefMenuManager initialItems={[]} />);
      expect(await axe(container)).toHaveNoViolations();

      fireEvent.click(screen.getByRole("button", { name: "Add dish" }));
      expect(await screen.findByRole("dialog")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Create dish" }));
      expect(await screen.findByText(/at least 2 characters/i)).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Dish name"), {
        target: { value: "Aloo Paratha Platter" },
      });
      fireEvent.change(screen.getByLabelText("Description"), {
        target: { value: "Two whole-wheat stuffed parathas with curd and pickle" },
      });
      fireEvent.change(screen.getByLabelText("Price (₹)"), { target: { value: "195" } });
      fireEvent.change(screen.getByLabelText("Packaging (₹)"), { target: { value: "15" } });
      fireEvent.change(screen.getByLabelText("Allergen tags (comma separated)"), {
        target: { value: "gluten, dairy" },
      });

      fireEvent.click(screen.getByRole("button", { name: "Create dish" }));

      await waitFor(() => {
        expect(upsertMenuItemActionMock).toHaveBeenCalledWith(
          expect.objectContaining({
            name: "Aloo Paratha Platter",
            basePricePaise: 19500,
            packagingFeePaise: 1500,
            allergenTags: ["gluten", "dairy"],
          })
        );
      });
      expect(await screen.findByText("Aloo Paratha Platter")).toBeInTheDocument();
    });

    it("transitions placed orders via Accept and Reject ConfirmDialog and passes axe", async () => {
      transitionOrderStatusActionMock
        .mockResolvedValueOnce({
          ok: true,
          data: {
            order_id: ORDER_ID_1,
            from_status: "placed",
            status: "accepted",
            actor_role: "chef",
          },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            order_id: ORDER_ID_2,
            from_status: "placed",
            status: "rejected",
            actor_role: "chef",
          },
        });

      const { container } = render(
        <ChefOrderQueue
          initialOrders={[
            {
              id: ORDER_ID_1,
              orderNumber: "ORD-2026-0201",
              kitchenName: "Spice Hearth Kitchen",
              status: "placed",
              totalPaise: 24000,
              itemCount: 1,
              itemSummary: "Thali ×1",
              createdAt: "2026-11-29T03:00:00.000Z",
            },
            {
              id: ORDER_ID_2,
              orderNumber: "ORD-2026-0202",
              kitchenName: "Spice Hearth Kitchen",
              status: "placed",
              totalPaise: 32000,
              itemCount: 2,
              itemSummary: "Pulao ×2",
              createdAt: "2026-11-29T03:05:00.000Z",
            },
          ]}
        />
      );

      expect(await axe(container)).toHaveNoViolations();

      const acceptButtons = screen.getAllByRole("button", { name: "Accept Order" });
      expect(acceptButtons[0]).toBeDefined();
      fireEvent.click(acceptButtons[0]!);

      await waitFor(() => {
        expect(transitionOrderStatusActionMock).toHaveBeenCalledWith({
          orderId: ORDER_ID_1,
          toStatus: "accepted",
        });
      });

      const rejectButtons = screen.getAllByRole("button", { name: "Reject" });
      fireEvent.click(rejectButtons[0]!);
      expect(await screen.findByText("Reject order ORD-2026-0202?")).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Rejection reason"), {
        target: { value: "Sold out early" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Reject order" }));

      await waitFor(() => {
        expect(transitionOrderStatusActionMock).toHaveBeenCalledWith({
          orderId: ORDER_ID_2,
          toStatus: "rejected",
          reason: "Sold out early",
        });
      });
    });
  });
});
