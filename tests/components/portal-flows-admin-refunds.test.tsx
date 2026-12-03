// @vitest-environment jsdom
// tests/components/portal-flows-admin-refunds.test.tsx
// Component interaction, Server Action wiring, and WCAG axe tests for Admin ManualRefundQueue.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const {
  refreshMock,
  approveManualRefundActionMock,
  processManualRefundActionMock,
  rejectManualRefundActionMock,
} = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  approveManualRefundActionMock: vi.fn(),
  processManualRefundActionMock: vi.fn(),
  rejectManualRefundActionMock: vi.fn(),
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

vi.mock("@/server/actions/refunds.actions", () => ({
  approveManualRefundAction: approveManualRefundActionMock,
  processManualRefundAction: processManualRefundActionMock,
  rejectManualRefundAction: rejectManualRefundActionMock,
}));

import { ManualRefundQueue } from "@/features/admin/manual-refund-queue";

const ORDER_ID_1 = "11111111-1111-4111-8111-111111111111";
const ORDER_ID_2 = "22222222-2222-4222-8222-222222222222";
const PAYMENT_ID_1 = "33333333-3333-4333-8333-333333333333";
const REFUND_ID_1 = "44444444-4444-4444-8444-444444444444";
const REFUND_ID_2 = "55555555-5555-4555-8555-555555555555";

describe("Admin ManualRefundQueue Portal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("executes requested->approved, approved->processed, and requested->rejected states cleanly", async () => {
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

    fireEvent.click(await screen.findByRole("button", { name: "Mark Processed" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm & Mark Processed" }));
    expect(await screen.findByText("External refund reference is required.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("External bank / UPI transfer reference"), {
      target: { value: "NEFT-990088" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm & Mark Processed" }));
    await waitFor(() => {
      expect(processManualRefundActionMock).toHaveBeenCalledWith(
        expect.objectContaining({ refundId: REFUND_ID_1, externalRefundReference: "NEFT-990088" })
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.change(await screen.findByLabelText("Rejection notes (required, min 5 characters)"), {
      target: { value: "Duplicate claim already settled" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reject Refund" }));
    await waitFor(() => {
      expect(rejectManualRefundActionMock).toHaveBeenCalledWith({
        refundId: REFUND_ID_2,
        adminNotes: "Duplicate claim already settled",
      });
    });
  });
});
