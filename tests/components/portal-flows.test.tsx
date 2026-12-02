// @vitest-environment jsdom
// tests/components/portal-flows.test.tsx
// Component interaction, Server Action wiring, and WCAG axe tests for Prompt 09 Chef & Admin portals.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const {
  refreshMock,
  upsertMenuItemActionMock,
  transitionOrderStatusActionMock,
  verifyManualUpiPaymentActionMock,
  approveManualRefundActionMock,
  processManualRefundActionMock,
  rejectManualRefundActionMock,
  updateRuntimeConfigActionMock,
} = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  upsertMenuItemActionMock: vi.fn(),
  transitionOrderStatusActionMock: vi.fn(),
  verifyManualUpiPaymentActionMock: vi.fn(),
  approveManualRefundActionMock: vi.fn(),
  processManualRefundActionMock: vi.fn(),
  rejectManualRefundActionMock: vi.fn(),
  updateRuntimeConfigActionMock: vi.fn(),
}));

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

vi.mock("@/server/actions/payments.actions", () => ({
  verifyManualUpiPaymentAction: verifyManualUpiPaymentActionMock,
}));

vi.mock("@/server/actions/refunds.actions", () => ({
  approveManualRefundAction: approveManualRefundActionMock,
  processManualRefundAction: processManualRefundActionMock,
  rejectManualRefundAction: rejectManualRefundActionMock,
}));

vi.mock("@/server/actions/admin-config.actions", () => ({
  updateRuntimeConfigAction: updateRuntimeConfigActionMock,
}));

vi.mock("@/server/actions/storage.actions", () => ({
  requestDishPhotoUploadUrlAction: vi.fn(),
  requestChefDocumentUploadUrlAction: vi.fn(),
}));

import { ManualRefundQueue } from "@/features/admin/manual-refund-queue";
import { ManualUpiQueue } from "@/features/admin/manual-upi-queue";
import { RuntimeConfigManager } from "@/features/admin/runtime-config-manager";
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
const PAYMENT_ID_1 = "33333333-3333-4333-8333-333333333333";
const REFUND_ID_1 = "44444444-4444-4444-8444-444444444444";
const REFUND_ID_2 = "55555555-5555-4555-8555-555555555555";

describe("Prompt 09 Chef & Admin Operational Portals", () => {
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

  describe("ManualUpiQueue", () => {
    it("confirms verification and requires rejection note via ConfirmDialog and passes axe", async () => {
      verifyManualUpiPaymentActionMock
        .mockResolvedValueOnce({
          ok: true,
          data: {
            payment_id: PAYMENT_ID_1,
            order_id: ORDER_ID_1,
            payment_status: "verified",
            order_status: "placed",
            journal_id: "j1",
          },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            payment_id: "33333333-3333-4333-8333-333333333399",
            order_id: ORDER_ID_2,
            payment_status: "rejected",
            order_status: "awaiting_payment",
            journal_id: null,
          },
        });

      const { container } = render(
        <ManualUpiQueue
          initialPayments={[
            {
              id: PAYMENT_ID_1,
              orderId: ORDER_ID_1,
              orderNumber: "ORD-2026-0301",
              amountPaise: 42000,
              status: "submitted",
              submittedUtr: "412345678901",
              utrSubmittedAt: "2026-11-29T03:10:00.000Z",
            },
            {
              id: "33333333-3333-4333-8333-333333333399",
              orderId: ORDER_ID_2,
              orderNumber: "ORD-2026-0302",
              amountPaise: 18500,
              status: "submitted",
              submittedUtr: "512345678902",
              utrSubmittedAt: "2026-11-29T03:12:00.000Z",
            },
          ]}
        />
      );

      expect(screen.getByText("412345678901")).toBeInTheDocument();
      expect(screen.getByText("₹420")).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();

      fireEvent.click(screen.getAllByRole("button", { name: "Verify Payment" })[0]!);
      expect(await screen.findByText("Confirm settlement for ORD-2026-0301?")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Confirm & Verify" }));

      await waitFor(() => {
        expect(verifyManualUpiPaymentActionMock).toHaveBeenCalledWith(
          expect.objectContaining({
            paymentId: PAYMENT_ID_1,
            decision: "verified",
          })
        );
      });

      fireEvent.click(screen.getByRole("button", { name: "Reject Payment" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm Rejection" }));
      expect(await screen.findByText(/at least 3 characters/i)).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Rejection reason (required)"), {
        target: { value: "UTR not in bank statement" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Confirm Rejection" }));

      await waitFor(() => {
        expect(verifyManualUpiPaymentActionMock).toHaveBeenLastCalledWith({
          paymentId: "33333333-3333-4333-8333-333333333399",
          decision: "rejected",
          verificationNote: "UTR not in bank statement",
        });
      });
    });
  });

  describe("ManualRefundQueue", () => {
    it("executes requested->approved, approved->processed, and requested->rejected states cleanly and passes axe", async () => {
      approveManualRefundActionMock.mockResolvedValue({
        ok: true,
        data: {
          refund_id: REFUND_ID_1,
          order_id: ORDER_ID_1,
          payment_id: PAYMENT_ID_1,
          status: "approved",
          amount_paise: 18000,
          journal_id: null,
        },
      });
      processManualRefundActionMock.mockResolvedValue({
        ok: true,
        data: {
          refund_id: REFUND_ID_1,
          order_id: ORDER_ID_1,
          payment_id: PAYMENT_ID_1,
          status: "processed",
          amount_paise: 18000,
          journal_id: "j2",
        },
      });
      rejectManualRefundActionMock.mockResolvedValue({
        ok: true,
        data: {
          refund_id: REFUND_ID_2,
          order_id: ORDER_ID_2,
          payment_id: PAYMENT_ID_1,
          status: "rejected",
          amount_paise: 12000,
          journal_id: null,
        },
      });

      const { container } = render(
        <ManualRefundQueue
          initialRefunds={[
            {
              id: REFUND_ID_1,
              orderId: ORDER_ID_1,
              orderNumber: "ORD-2026-0401",
              paymentId: PAYMENT_ID_1,
              paymentUtr: "412345678901",
              amountPaise: 18000,
              status: "requested",
              reasonCode: "chef_rejected",
              reasonNote: "Kitchen closed early",
              createdAt: "2026-11-29T03:15:00.000Z",
            },
            {
              id: REFUND_ID_2,
              orderId: ORDER_ID_2,
              orderNumber: "ORD-2026-0402",
              paymentId: PAYMENT_ID_1,
              paymentUtr: "512345678902",
              amountPaise: 12000,
              status: "requested",
              reasonCode: "other",
              reasonNote: "Duplicate request test",
              createdAt: "2026-11-29T03:16:00.000Z",
            },
          ]}
        />
      );

      expect(await axe(container)).toHaveNoViolations();

      fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]!);
      fireEvent.click(await screen.findByRole("button", { name: "Approve Refund" }));

      await waitFor(() => {
        expect(approveManualRefundActionMock).toHaveBeenCalledWith(REFUND_ID_1, undefined);
      });

      const markProcessedBtn = await screen.findByRole("button", { name: "Mark Processed" });
      fireEvent.click(markProcessedBtn);
      fireEvent.click(await screen.findByRole("button", { name: "Confirm & Mark Processed" }));
      expect(await screen.findByText("External refund reference is required.")).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("External bank / UPI transfer reference"), {
        target: { value: "NEFT-990088" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Confirm & Mark Processed" }));

      await waitFor(() => {
        expect(processManualRefundActionMock).toHaveBeenCalledWith(
          expect.objectContaining({
            refundId: REFUND_ID_1,
            externalRefundReference: "NEFT-990088",
          })
        );
      });

      fireEvent.click(screen.getByRole("button", { name: "Reject" }));
      fireEvent.change(
        await screen.findByLabelText("Rejection notes (required, min 5 characters)"),
        {
          target: { value: "Duplicate claim already settled" },
        }
      );
      fireEvent.click(screen.getByRole("button", { name: "Reject Refund" }));

      await waitFor(() => {
        expect(rejectManualRefundActionMock).toHaveBeenCalledWith({
          refundId: REFUND_ID_2,
          adminNotes: "Duplicate claim already settled",
        });
      });
    });
  });

  describe("RuntimeConfigManager", () => {
    it("enforces mandatory changeReason and Zod bounds before calling updateRuntimeConfigAction and passes axe", async () => {
      updateRuntimeConfigActionMock.mockResolvedValue({
        ok: true,
        data: {
          key: "commissionBps",
          value: 1800,
          is_public: false,
          updated_by: "admin-1",
          updated_at: "2026-11-29T04:00:00.000Z",
        },
      });

      const { container } = render(
        <RuntimeConfigManager
          initialConfigs={[
            {
              key: "commissionBps",
              value: 1500,
              isPublic: false,
              updatedAt: "2026-11-29T01:00:00.000Z",
            },
          ]}
        />
      );

      expect(await axe(container)).toHaveNoViolations();

      fireEvent.click(screen.getByRole("button", { name: "Edit commissionBps" }));
      expect(await screen.findByRole("dialog")).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("New value"), { target: { value: "1800" } });
      fireEvent.click(screen.getByRole("button", { name: "Save setting" }));
      expect(
        await screen.findByText("Change reason must be at least 5 characters.")
      ).toBeInTheDocument();
      expect(updateRuntimeConfigActionMock).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText("Change reason (required, min 5 characters)"), {
        target: { value: "Approved commission adjustment" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save setting" }));

      await waitFor(() => {
        expect(updateRuntimeConfigActionMock).toHaveBeenCalledWith({
          key: "commissionBps",
          value: 1800,
          changeReason: "Approved commission adjustment",
        });
      });
    });
  });
});
