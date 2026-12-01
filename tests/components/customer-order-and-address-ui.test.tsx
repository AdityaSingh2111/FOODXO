// @vitest-environment jsdom
// tests/components/customer-order-and-address-ui.test.tsx
// Component interaction, modal validation, and WCAG axe tests for OrderActionsPanel and AddressManager.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { cancelCustomerOrderActionMock, requestManualRefundActionMock, createAddressActionMock } =
  vi.hoisted(() => ({
    cancelCustomerOrderActionMock: vi.fn(),
    requestManualRefundActionMock: vi.fn(),
    createAddressActionMock: vi.fn(),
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

vi.mock("@/server/actions/orders.actions", () => ({
  cancelCustomerOrderAction: cancelCustomerOrderActionMock,
}));

vi.mock("@/server/actions/refunds.actions", () => ({
  requestManualRefundAction: requestManualRefundActionMock,
}));

vi.mock("@/server/actions/identity.actions", () => ({
  createAddressAction: createAddressActionMock,
  updateAddressAction: vi.fn(),
  deleteAddressAction: vi.fn(),
}));

import { AddressManager } from "@/features/identity/address-manager";
import { OrderActionsPanel } from "@/features/orders/order-actions-panel";

const ADDRESS_UUID = "44444444-4444-4444-8444-444444444444";
const LOCALITY_UUID = "55555555-5555-4555-8555-555555555555";
const ORDER_UUID = "66666666-6666-4666-8666-666666666666";
const PAYMENT_UUID = "77777777-7777-4777-8777-777777777777";

describe("Prompt 08 OrderActionsPanel and AddressManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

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
