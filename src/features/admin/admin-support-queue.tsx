// src/features/admin/admin-support-queue.tsx
// AAL2 Admin resolution console ordered by SLA urgency with reply thread and refund deep-links.
"use client";

import { LifeBuoy, RotateCcw, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  EmptyState,
  Input,
  StatusIndicator,
  SubmitButton,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { SupportThreadMessages } from "@/features/support/support-thread-messages";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_STATUS_META } from "@/lib/domain/support.types";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import {
  replySupportTicketAction,
  updateSupportTicketStatusAction,
} from "@/server/actions/support.actions";

import type { AdminSupportTicketView, SupportStatus } from "@/lib/domain/support.types";

export interface AdminSupportQueueProps {
  readonly initialTickets: readonly AdminSupportTicketView[];
}

/** Displays AAL2 support & dispute tickets ordered by `sla_due_at ASC` with instant status controls. */
export function AdminSupportQueue({ initialTickets }: AdminSupportQueueProps) {
  const router = useRouter();
  const [tickets, setTickets] = useState<readonly AdminSupportTicketView[]>(initialTickets);
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleReply(ticketId: string) {
    const body = (drafts[ticketId] ?? "").trim();
    if (!body) return;
    setBusyId(ticketId);

    try {
      const res = await replySupportTicketAction({ ticketId, body });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }

      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                status: t.status === "open" ? "in_progress" : t.status,
                messages: [
                  ...t.messages,
                  {
                    id: res.data.id,
                    senderRole: "admin",
                    body: res.data.body,
                    createdAt: res.data.created_at,
                  },
                ],
              }
            : t
        )
      );
      setDrafts((prev) => ({ ...prev, [ticketId]: "" }));
      toast.success("Admin reply posted.");
      router.refresh();
    } catch {
      toast.error("Unable to send support reply.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleStatusChange(ticketId: string, status: SupportStatus) {
    setBusyId(ticketId);
    try {
      const res = await updateSupportTicketStatusAction({ ticketId, status });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }

      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId ? { ...t, status, resolvedAt: res.data.resolved_at } : t
        )
      );
      toast.success(`Ticket updated to ${status.replaceAll("_", " ")}.`);
      router.refresh();
    } catch {
      toast.error("Unable to update ticket status.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
          Support &amp; Dispute Queue
        </h1>
        <p className="text-text-secondary text-sm">
          Resolve customer order delays, missing items, and refund disputes prioritized by SLA due
          timestamp.
        </p>
      </header>

      {tickets.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy className="size-5" />}
          title="No support tickets in queue"
          description="Customer dispute and order-help tickets submitted from /support appear here."
        />
      ) : (
        <div className="space-y-4">
          {tickets.map((ticket) => {
            const statusMeta = SUPPORT_STATUS_META[ticket.status];
            const isBusy = busyId === ticket.id;
            return (
              <Card key={ticket.id}>
                <CardHeader className="space-y-2 pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-text-secondary font-mono text-xs font-bold">
                        {ticket.ticketNumber}
                      </span>
                      {ticket.priority === "urgent" ? (
                        <Badge variant="danger">Urgent SLA</Badge>
                      ) : null}
                      {ticket.orderNumber ? (
                        <Badge variant="neutral">Order {ticket.orderNumber}</Badge>
                      ) : null}
                      {ticket.subscriptionNumber ? (
                        <Badge variant="neutral">Tiffin {ticket.subscriptionNumber}</Badge>
                      ) : null}
                    </div>
                    <StatusIndicator label={statusMeta.label} tone={statusMeta.tone} />
                  </div>

                  <h2 className="font-display text-text-primary text-base font-bold">
                    {ticket.subject}
                  </h2>
                  <p className="text-text-secondary text-xs">
                    {ticket.customerName} · {SUPPORT_CATEGORY_LABELS[ticket.category]} · SLA due{" "}
                    {formatIstDateTime(ticket.slaDueAt)}
                  </p>
                </CardHeader>

                <CardContent className="space-y-3">
                  <SupportThreadMessages messages={ticket.messages} />

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      type="text"
                      aria-label={`Reply to ${ticket.ticketNumber}`}
                      placeholder="Write customer support response..."
                      value={drafts[ticket.id] ?? ""}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                      }
                      className="min-h-[44px] flex-1"
                    />
                    <SubmitButton
                      type="button"
                      size="md"
                      isLoading={isBusy}
                      onClick={() => void handleReply(ticket.id)}
                      className="min-h-[44px] shrink-0"
                    >
                      <Send aria-hidden="true" className="size-4" />
                      <span>Reply</span>
                    </SubmitButton>
                  </div>

                  <div className="border-border-subtle flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                    <div className="flex flex-wrap gap-2">
                      {ticket.status !== "in_progress" && ticket.status !== "resolved" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(ticket.id, "in_progress")}
                          className="min-h-[44px]"
                        >
                          Mark In Progress
                        </Button>
                      ) : null}
                      {ticket.status !== "resolved" ? (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(ticket.id, "resolved")}
                          className="min-h-[48px]"
                        >
                          Resolve Ticket
                        </Button>
                      ) : null}
                      {ticket.status !== "closed" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(ticket.id, "closed")}
                          className="min-h-[44px]"
                        >
                          Close
                        </Button>
                      ) : null}
                    </div>

                    {ticket.orderId || ticket.subscriptionId ? (
                      <Button asChild variant="outline" size="sm" className="min-h-[44px]">
                        <Link href={routes.admin.refunds}>
                          <RotateCcw aria-hidden="true" className="size-4" />
                          <span>Open Refunds</span>
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
