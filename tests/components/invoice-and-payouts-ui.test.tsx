// @vitest-environment jsdom
// tests/components/invoice-and-payouts-ui.test.tsx
// Component & vitest-axe WCAG tests for /orders/[id]/invoice, /chef/payouts, and /admin/payouts.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { createBatchMock, markPaidMock, refreshMock, invoiceDataMock, authMock } = vi.hoisted(
  () => ({
    createBatchMock: vi.fn(),
    markPaidMock: vi.fn(),
    refreshMock: vi.fn(),
    invoiceDataMock: vi.fn(),
    authMock: vi.fn().mockResolvedValue("cust-1"),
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
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), refresh: refreshMock, replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/server/auth/session", () => ({ requireAuthenticatedUser: authMock }));
vi.mock("@/server/domains/orders/order-invoice.service", () => ({
  getAuthorizedOrderInvoice: invoiceDataMock,
}));
vi.mock("@/server/actions/payouts.actions", () => ({
  createKitchenPayoutBatchAction: createBatchMock,
  markKitchenPayoutPaidAction: markPaidMock,
}));

import OrderInvoicePage from "@/app/orders/[id]/invoice/page";
import { AdminPayoutsView } from "@/features/admin/admin-payouts-view";
import { ChefPayoutsView } from "@/features/chef/chef-payouts-view";
import { OrderInvoiceView } from "@/features/orders/order-invoice-view";

const ORDER_UUID = "22222222-2222-4222-8222-222222222222";
const KITCHEN_UUID = "44444444-4444-4444-8444-444444444444";
const PAYOUT_UUID = "55555555-5555-4555-8555-555555555555";

const makeBatchView = (status: string, utrReference: string | null = null) => ({
  id: PAYOUT_UUID,
  kitchenId: KITCHEN_UUID,
  kitchenName: "Annapurna Home Kitchen",
  periodStart: "2026-12-01",
  periodEnd: "2026-12-03",
  grossPaise: 100000,
  commissionPaise: 15000,
  adjustmentsPaise: 0,
  netPayoutPaise: 85000,
  status,
  utrReference,
  paidAt: utrReference ? "2026-12-03T11:00:00.000Z" : null,
  notes: null,
  createdAt: "2026-12-03T10:00:00.000Z",
});

const UNSETTLED_MOCK = {
  kitchenId: KITCHEN_UUID,
  kitchenName: "Annapurna Home Kitchen",
  commissionBps: 1500,
  eligibleOrderCount: 4,
  eligibleSubscriptionCount: 1,
  grossPaise: 100000,
  commissionPaise: 15000,
  gatewayFeeSharePaise: 0,
  pendingClawbackPaise: 0,
  netPayablePaise: 85000,
};

describe("GST Tax Invoice & Chef/Admin Payouts UI", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("blocks pending awaiting_payment invoice cleanly and renders paid GST invoice with 0 axe violations", async () => {
    invoiceDataMock.mockResolvedValueOnce({
      orderId: ORDER_UUID,
      orderNumber: "ORD-20261203-0001",
      invoiceNumber: null,
    });
    render(await OrderInvoicePage({ params: Promise.resolve({ id: ORDER_UUID }) }));
    expect(screen.getByText(/Tax invoice pending payment confirmation/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to Order/i })).toHaveAttribute(
      "href",
      `/orders/${ORDER_UUID}`
    );
    cleanup();

    const { container } = render(
      <OrderInvoiceView
        invoice={{
          orderId: ORDER_UUID,
          orderNumber: "ORD-20261203-0001",
          invoiceNumber: "INV-2026-27-00042",
          orderStatus: "placed",
          issuedAt: "2026-12-03T08:00:00.000Z",
          kitchenName: "Annapurna Home Kitchen",
          kitchenFssaiNumber: "13326099001122",
          kitchenLocality: "Central Block, Delhi",
          recipientName: "Asha Sharma",
          deliveryLines: ["42 Park Lane", "Central Block, Delhi, 110017"],
          items: [
            {
              id: "oi-1",
              name: "Special Thali",
              quantity: 2,
              unitPricePaise: 20000,
              packagingFeePaise: 1000,
              lineTotalPaise: 42000,
            },
          ],
          subtotalPaise: 40000,
          packagingFeePaise: 2000,
          deliveryFeePaise: 3000,
          discountPaise: 0,
          foodTaxPaise: 2000,
          deliveryTaxPaise: 0,
          gstBreakdown: {
            totalTaxPaise: 2000,
            cgstPaise: 1000,
            sgstPaise: 1000,
            effectiveTaxRatePct: 5,
          },
          grandTotalPaise: 47000,
          paymentMethodLabel: "Razorpay UPI / Card",
          maskedPaymentRef: "••••Rzp1",
          paidAt: "2026-12-03T08:00:00.000Z",
          processedRefunds: [
            {
              id: "ref-1",
              amountPaise: 10000,
              status: "processed",
              reasonNote: "Missing dessert cup",
              reference: "••••Rfnd1",
              createdAt: "2026-12-03T09:00:00.000Z",
            },
          ],
          totalRefundedPaise: 10000,
        }}
      />
    );

    expect(screen.getByRole("heading", { level: 1, name: "Tax Invoice" })).toBeInTheDocument();
    expect(screen.getByText(/INV-2026-27-00042/)).toBeInTheDocument();
    expect(screen.getByText("13326099001122")).toBeInTheDocument();
    expect(screen.getByText(/CGST \(2\.5%\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Credit Note \/ Issued Refunds/i)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders ChefPayoutsView and AdminPayoutsView settlement flows with 0 axe violations", async () => {
    const chefRender = render(
      <ChefPayoutsView
        summary={{
          kitchenId: KITCHEN_UUID,
          kitchenName: "Annapurna Home Kitchen",
          commissionBps: 1500,
          totalPaidOutPaise: 85000,
          unsettled: UNSETTLED_MOCK,
          batches: [makeBatchView("paid", "NEFT26113001")],
        }}
      />
    );
    expect(
      screen.getByRole("heading", { level: 1, name: /Earnings & Payouts/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/NEFT26113001/).length).toBeGreaterThanOrEqual(1);
    expect(await axe(chefRender.container)).toHaveNoViolations();
    chefRender.unmount();

    createBatchMock.mockResolvedValueOnce({ ok: true, data: makeBatchView("approved") });
    markPaidMock.mockResolvedValueOnce({ ok: true, data: makeBatchView("paid", "NEFT26120399") });

    const adminRender = render(
      <AdminPayoutsView
        defaultPeriodStart="2026-12-01"
        defaultPeriodEnd="2026-12-03"
        initialOverview={{ kitchens: [UNSETTLED_MOCK], batches: [] }}
      />
    );
    expect(await axe(adminRender.container)).toHaveNoViolations();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Create Settlement Batch/i }));
    });
    await waitFor(() => expect(createBatchMock).toHaveBeenCalledTimes(1));

    fireEvent.change(await screen.findByLabelText("Bank UTR / NEFT Ref"), {
      target: { value: "NEFT26120399" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Mark Paid \(UTR\)/i }));
    });
    await waitFor(() =>
      expect(markPaidMock).toHaveBeenCalledWith(
        expect.objectContaining({ payoutId: PAYOUT_UUID, bankReference: "NEFT26120399" })
      )
    );
  });
});
