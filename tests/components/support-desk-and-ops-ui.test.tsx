// @vitest-environment jsdom
// tests/components/support-desk-and-ops-ui.test.tsx
// Component interaction & vitest-axe WCAG checks for /support Desk, /admin/support, PIN, Vacation, & Outbox UI.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const {
  refreshMock,
  createTicketMock,
  replyTicketMock,
  updateTicketStatusMock,
  scheduleVacationMock,
  retryOutboxMock,
} = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  createTicketMock: vi.fn(),
  replyTicketMock: vi.fn(),
  updateTicketStatusMock: vi.fn(),
  scheduleVacationMock: vi.fn(),
  retryOutboxMock: vi.fn(),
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
vi.mock("@/server/actions/support.actions", () => ({
  createSupportTicketAction: createTicketMock,
  replySupportTicketAction: replyTicketMock,
  updateSupportTicketStatusAction: updateTicketStatusMock,
}));
vi.mock("@/server/actions/vacations.actions", () => ({
  scheduleChefVacationAction: scheduleVacationMock,
  cancelChefVacationAction: vi.fn(),
}));
vi.mock("@/server/actions/admin-ops.actions", () => ({
  retryFailedOutboxItemAction: retryOutboxMock,
}));

import { AdminSupportQueue } from "@/features/admin/admin-support-queue";
import { FailedOutboxCard } from "@/features/admin/failed-outbox-card";
import { ChefVacationCard } from "@/features/chef/chef-vacation-card";
import { DeliveryPinBanner } from "@/features/orders/delivery-pin-banner";
import { SupportTicketPanel } from "@/features/support/support-ticket-panel";

describe("Support Desk, Admin Queue, Delivery PIN, Chef Vacation & Outbox UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("submits authenticated support tickets cleanly and passes axe checks", async () => {
    createTicketMock.mockResolvedValue({
      ok: true,
      data: {
        id: "t-1",
        ticketNumber: "SUP-20261203-4821",
        category: "order_delay",
        subject: "Lunch delayed by 20 mins",
        description: "Waiting at gate for lunch parcel.",
        status: "open",
        priority: "urgent",
        orderId: "ord-1",
        orderNumber: "ORD-2026-009",
        subscriptionId: null,
        subscriptionNumber: null,
        slaDueAt: "2026-12-04T06:00:00Z",
        resolvedAt: null,
        createdAt: "2026-12-03T06:00:00Z",
        updatedAt: "2026-12-03T06:00:00Z",
        messages: [
          {
            id: "m-1",
            senderRole: "customer",
            body: "Waiting at gate for lunch parcel.",
            createdAt: "2026-12-03T06:00:00Z",
          },
        ],
      },
    });

    const { container } = render(
      <main>
        <h1>Help &amp; Support</h1>
        <SupportTicketPanel
          initialData={{
            linkOptions: [
              {
                id: "ord-1",
                type: "order",
                referenceNumber: "ORD-2026-009",
                label: "Order ORD-2026-009 (placed)",
              },
            ],
            tickets: [],
          }}
        />
      </main>
    );

    fireEvent.change(screen.getByLabelText("Related Order or Tiffin (Optional)"), {
      target: { value: "order:ord-1" },
    });
    fireEvent.change(screen.getByLabelText("Subject"), {
      target: { value: "Lunch delayed by 20 mins" },
    });
    fireEvent.change(screen.getByLabelText("Details"), {
      target: { value: "Waiting at gate for lunch parcel." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit Support Ticket" }));

    await waitFor(() => {
      expect(createTicketMock).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: "ord-1",
          subject: "Lunch delayed by 20 mins",
        })
      );
      expect(screen.getByText(/SUP-20261203-4821/i)).toBeInTheDocument();
    });
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders AdminSupportQueue resolution actions, DeliveryPinBanner, ChefVacationCard, & FailedOutboxCard with 0 axe violations", async () => {
    updateTicketStatusMock.mockResolvedValue({
      ok: true,
      data: { resolved_at: "2026-12-03T08:00:00Z" },
    });
    scheduleVacationMock.mockResolvedValue({
      ok: true,
      data: {
        vacation: {
          id: "vac-new",
          startDate: "2026-12-10",
          endDate: "2026-12-12",
          reason: "Festival",
          status: "active",
          createdAt: "2026-12-03T06:00:00Z",
        },
        impactedSubscriptionsCount: 1,
        extendedMealsTotal: 3,
      },
    });

    const { container } = render(
      <main>
        <AdminSupportQueue
          initialTickets={[
            {
              id: "t-2",
              ticketNumber: "SUP-20261203-7711",
              userId: "cust-2",
              customerName: "Riya Sharma",
              category: "payment_refund",
              subject: "Need refund check",
              description: "Double UPI debit.",
              status: "open",
              priority: "urgent",
              orderId: "ord-2",
              orderNumber: "ORD-2026-011",
              subscriptionId: null,
              subscriptionNumber: null,
              slaDueAt: "2026-12-04T06:00:00Z",
              resolvedAt: null,
              createdAt: "2026-12-03T06:00:00Z",
              updatedAt: "2026-12-03T06:00:00Z",
              messages: [
                {
                  id: "m-2",
                  senderRole: "customer",
                  body: "Double UPI debit.",
                  createdAt: "2026-12-03T06:00:00Z",
                },
              ],
            },
          ]}
        />
        <DeliveryPinBanner pin="4829" />
        <ChefVacationCard
          initialState={{
            kitchenId: "k-1",
            kitchenName: "Annapurna Rasoi",
            todayIst: "2026-12-03",
            activeSubscriptionsCount: 4,
            vacations: [],
          }}
        />
        <FailedOutboxCard
          count={1}
          items={[
            {
              id: "out-1",
              channel: "email",
              templateKey: "order_placed",
              status: "dead_letter",
              attempts: 5,
              errorMessage: "Provider timeout",
              createdAt: "2026-12-03T06:00:00Z",
            },
          ]}
        />
      </main>
    );

    retryOutboxMock.mockResolvedValue({
      ok: true,
      data: { notificationId: "out-1", status: "pending", templateKey: "order_placed" },
    });
    expect(screen.getByText("4 8 2 9")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Refunds" })).toHaveAttribute(
      "href",
      "/admin/refunds"
    );
    fireEvent.click(screen.getByRole("button", { name: "Resolve Ticket" }));
    await waitFor(() => {
      expect(updateTicketStatusMock).toHaveBeenCalledWith({ ticketId: "t-2", status: "resolved" });
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry order_placed" }));
    await waitFor(() => {
      expect(retryOutboxMock).toHaveBeenCalledWith({ notificationId: "out-1" });
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});
