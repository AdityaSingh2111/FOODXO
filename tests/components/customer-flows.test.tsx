// @vitest-environment jsdom
// tests/components/customer-flows.test.tsx
// Component interaction, validation, Server Action wiring, and WCAG axe tests for Prompt 08 customer flows.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const {
  pushMock,
  refreshMock,
  placeOrderActionMock,
  submitManualUpiUtrActionMock,
  cancelCustomerOrderActionMock,
  requestManualRefundActionMock,
  createAddressActionMock,
  updateAddressActionMock,
  deleteAddressActionMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  placeOrderActionMock: vi.fn(),
  submitManualUpiUtrActionMock: vi.fn(),
  cancelCustomerOrderActionMock: vi.fn(),
  requestManualRefundActionMock: vi.fn(),
  createAddressActionMock: vi.fn(),
  updateAddressActionMock: vi.fn(),
  deleteAddressActionMock: vi.fn(),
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
    push: pushMock,
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/server/actions/checkout.actions", () => ({
  placeOrderAction: placeOrderActionMock,
}));

vi.mock("@/server/actions/payments.actions", () => ({
  submitManualUpiUtrAction: submitManualUpiUtrActionMock,
}));

vi.mock("@/server/actions/orders.actions", () => ({
  cancelCustomerOrderAction: cancelCustomerOrderActionMock,
}));

vi.mock("@/server/actions/refunds.actions", () => ({
  requestManualRefundAction: requestManualRefundActionMock,
}));

vi.mock("@/server/actions/identity.actions", () => ({
  createAddressAction: createAddressActionMock,
  updateAddressAction: updateAddressActionMock,
  deleteAddressAction: deleteAddressActionMock,
}));

import { CheckoutFlow } from "@/features/checkout/checkout-flow";
import { ScheduleCartBuilder } from "@/features/discovery/schedule-cart-builder";
import { AddressManager } from "@/features/identity/address-manager";
import { ManualUpiPanel } from "@/features/orders/manual-upi-panel";
import { OrderActionsPanel } from "@/features/orders/order-actions-panel";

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

  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: true,
  });
}

const KITCHEN_UUID = "11111111-1111-4111-8111-111111111111";
const SCHEDULE_UUID = "22222222-2222-4222-8222-222222222222";
const SCHEDULE_ITEM_UUID = "33333333-3333-4333-8333-333333333333";
const ADDRESS_UUID = "44444444-4444-4444-8444-444444444444";
const LOCALITY_UUID = "55555555-5555-4555-8555-555555555555";
const ORDER_UUID = "66666666-6666-4666-8666-666666666666";
const PAYMENT_UUID = "77777777-7777-4777-8777-777777777777";

describe("Prompt 08 Customer Transactional & Discovery Flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    installDomEnvMocks();
  });

  describe("ScheduleCartBuilder", () => {
    it("steps portions within stock/max bounds, updates checkout link, disables expired slots, and passes axe", async () => {
      const futureCutoff = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const pastCutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const windowStart = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
      const windowEnd = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

      const { container } = render(
        <ScheduleCartBuilder
          kitchenId={KITCHEN_UUID}
          kitchenName="Annapurna Home Kitchen"
          isAcceptingOrders
          minOrderPaise={15000}
          schedules={[
            {
              id: SCHEDULE_UUID,
              serviceDate: "2026-11-30",
              mealSlot: "lunch",
              orderCutoffAt: futureCutoff,
              deliveryWindowStart: windowStart,
              deliveryWindowEnd: windowEnd,
              items: [
                {
                  menuScheduleItemId: SCHEDULE_ITEM_UUID,
                  name: "Rajma Chawal Bowl",
                  description: "Slow-simmered Kashmiri rajma with steamed basmati rice",
                  portionDescription: "450g bowl",
                  dietaryType: "veg",
                  allergenTags: ["dairy"],
                  unitPricePaise: 18000,
                  packagingFeePaise: 1500,
                  remainingPortions: 5,
                  maxPerOrder: 2,
                },
              ],
            },
            {
              id: "22222222-2222-4222-8222-222222222299",
              serviceDate: "2026-11-30",
              mealSlot: "dinner",
              orderCutoffAt: pastCutoff,
              deliveryWindowStart: windowStart,
              deliveryWindowEnd: windowEnd,
              items: [
                {
                  menuScheduleItemId: "33333333-3333-4333-8333-333333333399",
                  name: "Closed Slot Thali",
                  description: "Already closed dinner batch",
                  portionDescription: "1 full meal",
                  dietaryType: "veg",
                  allergenTags: [],
                  unitPricePaise: 22000,
                  packagingFeePaise: 1500,
                  remainingPortions: 4,
                  maxPerOrder: 2,
                },
              ],
            },
          ]}
        />
      );

      expect(
        screen.getByRole("button", { name: "Increase quantity for Closed Slot Thali" })
      ).toBeDisabled();

      const addRajmaBtn = screen.getByRole("button", {
        name: "Increase quantity for Rajma Chawal Bowl",
      });
      fireEvent.click(addRajmaBtn);
      fireEvent.click(addRajmaBtn);

      expect(addRajmaBtn).toBeDisabled();
      expect(screen.getByText(/2 items selected/i)).toBeInTheDocument();
      expect(screen.getByText("₹360")).toBeInTheDocument();

      const checkoutLink = screen.getByRole("link", { name: "Proceed to checkout" });
      expect(checkoutLink).toHaveAttribute(
        "href",
        `/checkout?kitchenId=${KITCHEN_UUID}&scheduleId=${SCHEDULE_UUID}&items=${encodeURIComponent(`${SCHEDULE_ITEM_UUID}:2`)}`
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Decrease quantity for Rajma Chawal Bowl" })
      );
      expect(screen.getByText(/1 item selected/i)).toBeInTheDocument();
      expect(addRajmaBtn).not.toBeDisabled();

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("CheckoutFlow", () => {
    it("displays pricing breakdown, submits idempotent order, surfaces OUT_OF_STOCK errors, and passes axe", async () => {
      placeOrderActionMock
        .mockResolvedValueOnce({
          ok: false,
          error: {
            code: "OUT_OF_STOCK",
            message: "Insufficient remaining portions for selected dish.",
          },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            order_id: ORDER_UUID,
            order_number: "ORD-2026-0101",
            invoice_number: "INV-2026-0101",
            status: "awaiting_payment",
            payment_id: PAYMENT_UUID,
            payment_status: "initiated",
            subtotal_paise: 36000,
            packaging_fee_paise: 3000,
            delivery_fee_paise: 3000,
            discount_paise: 0,
            food_tax_paise: 0,
            delivery_tax_paise: 0,
            grand_total_paise: 42000,
            platform_fee_paise: 5400,
            kitchen_net_paise: 30600,
            expires_at: null,
            idempotent_replay: false,
            pricingPreview: {
              subtotalPaise: 36000,
              packagingFeePaise: 3000,
              deliveryFeePaise: 3000,
              discountPaise: 0,
              foodTaxPaise: 0,
              deliveryTaxPaise: 0,
              grandTotalPaise: 42000,
              platformFeePaise: 5400,
              kitchenNetPaise: 30600,
            },
          },
        });

      const futureCutoff = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

      const { container } = render(
        <CheckoutFlow
          kitchen={{
            id: KITCHEN_UUID,
            slug: "annapurna-kitchen",
            displayName: "Annapurna Home Kitchen",
            localityId: LOCALITY_UUID,
            commissionBps: 1500,
          }}
          schedule={{
            id: SCHEDULE_UUID,
            serviceDate: "2026-11-30",
            mealSlot: "lunch",
            orderCutoffAt: futureCutoff,
            deliveryWindowStart: futureCutoff,
            deliveryWindowEnd: futureCutoff,
          }}
          items={[
            {
              menuScheduleItemId: SCHEDULE_ITEM_UUID,
              name: "Rajma Chawal Bowl",
              portionDescription: "450g bowl",
              dietaryType: "veg",
              unitPricePaise: 18000,
              packagingFeePaise: 1500,
              quantity: 2,
            },
          ]}
          initialAddresses={[
            {
              id: ADDRESS_UUID,
              localityId: LOCALITY_UUID,
              label: "Home",
              recipientName: "Asha Kulkarni",
              recipientPhone: "+919876543210",
              line1: "42 Park Avenue",
              line2: null,
              landmark: "Near Central Park",
              pincode: "110060",
            },
          ]}
          localities={[{ id: LOCALITY_UUID, name: "Central Block", city: "New Delhi" }]}
          pricingConfig={{
            minOrderPaise: 15000,
            deliveryFeePaise: 3000,
            freeDeliveryThresholdPaise: 49900,
            foodTaxBps: 0,
            deliveryTaxBps: 0,
          }}
        />
      );

      expect(screen.getByText("₹420")).toBeInTheDocument();
      expect(screen.queryByText("Taxes")).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();

      const placeBtn = screen.getByRole("button", { name: "Proceed to UPI payment" });
      fireEvent.click(placeBtn);

      expect(
        await screen.findByText("Insufficient remaining portions for selected dish.")
      ).toBeInTheDocument();

      fireEvent.click(placeBtn);

      await waitFor(() => {
        expect(placeOrderActionMock).toHaveBeenCalledTimes(2);
      });
      expect(placeOrderActionMock.mock.calls[0]?.[0]).toMatchObject({
        addressId: ADDRESS_UUID,
        kitchenId: KITCHEN_UUID,
        scheduleId: SCHEDULE_UUID,
      });
      expect(pushMock).toHaveBeenCalledWith(`/orders/${ORDER_UUID}`);
    });
  });

  describe("ManualUpiPanel", () => {
    it("rejects non-12-digit UTRs inline, surfaces DUPLICATE_UTR, confirms pending state on success, and passes axe", async () => {
      submitManualUpiUtrActionMock
        .mockResolvedValueOnce({
          ok: false,
          error: {
            code: "DUPLICATE_UTR",
            message: "This 12-digit UTR has already been submitted.",
          },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            payment_id: PAYMENT_UUID,
            order_id: ORDER_UUID,
            payment_status: "submitted",
            order_status: "awaiting_payment",
            submitted_utr: "412345678901",
            utr_submitted_at: "2026-11-29T04:00:00.000Z",
          },
        });

      const { container } = render(
        <ManualUpiPanel
          orderId={ORDER_UUID}
          paymentId={PAYMENT_UUID}
          orderStatus="awaiting_payment"
          paymentStatus="initiated"
          amountPaise={42000}
        />
      );

      const utrInput = screen.getByLabelText("12-digit UPI UTR reference");
      fireEvent.change(utrInput, { target: { value: "12345" } });
      fireEvent.click(screen.getByRole("button", { name: "Submit 12-digit UTR" }));

      expect(
        await screen.findByText("UTR must be an exact 12-digit numeric reference.")
      ).toBeInTheDocument();
      expect(submitManualUpiUtrActionMock).not.toHaveBeenCalled();
      expect(await axe(container)).toHaveNoViolations();

      fireEvent.change(utrInput, { target: { value: "412345678901" } });
      fireEvent.click(screen.getByRole("button", { name: "Submit 12-digit UTR" }));

      expect(
        await screen.findByText("This 12-digit UTR has already been submitted.")
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Submit 12-digit UTR" }));

      expect(
        await screen.findByText("UTR Submitted — Pending Admin Verification")
      ).toBeInTheDocument();
      expect(screen.getByText("412345678901")).toBeInTheDocument();
      expect(refreshMock).toHaveBeenCalled();
    });
  });

  describe("OrderActionsPanel and AddressManager", () => {
    it("opens ConfirmDialog cancellation and manual refund modal with validation and passes axe", async () => {
      cancelCustomerOrderActionMock.mockResolvedValue({
        ok: true,
        data: {
          order_id: ORDER_UUID,
          from_status: "placed",
          status: "cancelled",
          actor_role: "customer",
        },
      });
      requestManualRefundActionMock.mockResolvedValue({
        ok: true,
        data: {
          refund_id: "88888888-8888-4888-8888-888888888888",
          order_id: ORDER_UUID,
          payment_id: PAYMENT_UUID,
          status: "requested",
          amount_paise: 42000,
          journal_id: null,
        },
      });

      const futureDelivery = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

      const { container } = render(
        <OrderActionsPanel
          orderId={ORDER_UUID}
          orderStatus="placed"
          paymentId={PAYMENT_UUID}
          paymentStatus="verified"
          remainingRefundablePaise={42000}
          cancelBeforeAccept
          cancelCutoffMinutes={90}
          deliveryWindowStart={futureDelivery}
        />
      );

      expect(await axe(container)).toHaveNoViolations();

      fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
      expect(await screen.findByText("Cancel this order?")).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Cancellation reason"), {
        target: { value: "Plan changed" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));

      await waitFor(() => {
        expect(cancelCustomerOrderActionMock).toHaveBeenCalledWith(ORDER_UUID, "Plan changed");
      });

      fireEvent.click(screen.getByRole("button", { name: "Request manual refund" }));
      expect(await screen.findByRole("dialog")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Submit refund request" }));
      expect(
        await screen.findByText("Reason note must be at least 5 characters.")
      ).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Details for reviewer"), {
        target: { value: "Ordered wrong slot time" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Submit refund request" }));

      await waitFor(() => {
        expect(requestManualRefundActionMock).toHaveBeenCalledTimes(1);
      });
    });

    it("validates and creates a delivery address via AddressManager modal and passes axe", async () => {
      createAddressActionMock.mockResolvedValue({
        ok: true,
        data: {
          id: ADDRESS_UUID,
          locality_id: LOCALITY_UUID,
          profile_id: "99999999-9999-4999-8999-999999999999",
          label: "Home",
          recipient_name: "Rohan Verma",
          recipient_phone: "+919876543210",
          line1: "24B Rose Lane",
          line2: null,
          landmark: "Near Metro Gate 2",
          pincode: "110060",
          is_default: false,
          created_at: "2026-11-29T00:00:00.000Z",
          updated_at: "2026-11-29T00:00:00.000Z",
        },
      });

      const { container } = render(
        <AddressManager
          initialAddresses={[]}
          localities={[{ id: LOCALITY_UUID, name: "Central Block", city: "New Delhi" }]}
        />
      );

      expect(await axe(container)).toHaveNoViolations();

      fireEvent.click(screen.getByRole("button", { name: "Add address" }));
      expect(await screen.findByRole("dialog")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Save address" }));
      expect(
        await screen.findByText("Recipient name must be at least 2 characters.")
      ).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Recipient name"), {
        target: { value: "Rohan Verma" },
      });
      fireEvent.change(screen.getByLabelText("Recipient phone (+91)"), {
        target: { value: "9876543210" },
      });
      fireEvent.change(screen.getByLabelText("House / Flat / Street"), {
        target: { value: "24B Rose Lane" },
      });
      fireEvent.change(screen.getByLabelText("Landmark"), {
        target: { value: "Near Metro Gate 2" },
      });
      fireEvent.change(screen.getByLabelText("Pincode"), { target: { value: "110060" } });

      fireEvent.click(screen.getByRole("button", { name: "Save address" }));

      await waitFor(() => {
        expect(createAddressActionMock).toHaveBeenCalledTimes(1);
      });
      expect(await screen.findByText(/Rohan Verma/i)).toBeInTheDocument();
    });
  });
});
