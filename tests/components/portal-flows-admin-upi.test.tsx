// @vitest-environment jsdom
// tests/components/portal-flows-admin-upi.test.tsx
// Component interaction, Server Action wiring, and WCAG axe tests for Admin UPI & RuntimeConfigManager.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { refreshMock, verifyManualUpiPaymentActionMock, updateRuntimeConfigActionMock } = vi.hoisted(
  () => ({
    refreshMock: vi.fn(),
    verifyManualUpiPaymentActionMock: vi.fn(),
    updateRuntimeConfigActionMock: vi.fn(),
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

vi.mock("@/server/actions/payments.actions", () => ({
  verifyManualUpiPaymentAction: verifyManualUpiPaymentActionMock,
}));

vi.mock("@/server/actions/admin-config.actions", () => ({
  updateRuntimeConfigAction: updateRuntimeConfigActionMock,
}));

import { ManualUpiQueue } from "@/features/admin/manual-upi-queue";
import { RuntimeConfigManager } from "@/features/admin/runtime-config-manager";

const ORDER_ID_1 = "11111111-1111-4111-8111-111111111111";
const ORDER_ID_2 = "22222222-2222-4222-8222-222222222222";
const PAYMENT_ID_1 = "33333333-3333-4333-8333-333333333333";

describe("Admin ManualUpiQueue & RuntimeConfigManager Portals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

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
        expect.objectContaining({ paymentId: PAYMENT_ID_1, decision: "verified" })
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

  it("enforces mandatory changeReason and Zod bounds in RuntimeConfigManager and passes axe", async () => {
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
    fireEvent.change(await screen.findByLabelText("New value"), { target: { value: "1800" } });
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
