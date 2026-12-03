// src/features/support/support-ticket-list.tsx
// Authenticated user's support ticket thread list with live follow-up reply input on /support.
"use client";

import { Send } from "lucide-react";

import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  Input,
  StatusIndicator,
  SubmitButton,
} from "@/components/ui";
import { SupportThreadMessages } from "@/features/support/support-thread-messages";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_STATUS_META } from "@/lib/domain/support.types";
import { formatIstDateTime } from "@/lib/utils/ist-format";

import type { SupportTicketView } from "@/lib/domain/support.types";

export interface SupportTicketListProps {
  readonly tickets: readonly SupportTicketView[];
  readonly replyDrafts: Readonly<Record<string, string>>;
  readonly replyBusyId: string | null;
  readonly onDraftChange: (ticketId: string, body: string) => void;
  readonly onSendReply: (ticketId: string) => void;
}

/** Renders the signed-in user's submitted support tickets, statuses, and reply controls. */
export function SupportTicketList({
  tickets,
  replyDrafts,
  replyBusyId,
  onDraftChange,
  onSendReply,
}: SupportTicketListProps) {
  if (tickets.length === 0) return null;

  return (
    <section aria-labelledby="your-tickets-heading" className="space-y-3">
      <h2
        id="your-tickets-heading"
        className="font-display text-text-primary text-lg font-bold tracking-tight"
      >
        Your Support Tickets ({String(tickets.length)})
      </h2>

      <div className="space-y-3">
        {tickets.map((ticket) => {
          const statusMeta = SUPPORT_STATUS_META[ticket.status];
          return (
            <Card key={ticket.id}>
              <CardHeader className="space-y-1.5 pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-text-secondary font-mono text-xs font-semibold">
                    {ticket.ticketNumber}
                    {ticket.orderNumber ? ` · ${ticket.orderNumber}` : ""}
                    {ticket.subscriptionNumber ? ` · ${ticket.subscriptionNumber}` : ""}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {ticket.priority === "urgent" ? <Badge variant="danger">Urgent</Badge> : null}
                    <StatusIndicator label={statusMeta.label} tone={statusMeta.tone} />
                  </div>
                </div>
                <h3 className="font-display text-text-primary text-base font-bold">
                  {ticket.subject}
                </h3>
                <p className="text-text-tertiary text-xs">
                  {SUPPORT_CATEGORY_LABELS[ticket.category]} · Opened{" "}
                  {formatIstDateTime(ticket.createdAt)}
                </p>
              </CardHeader>

              <CardContent className="space-y-3">
                <SupportThreadMessages messages={ticket.messages} />

                {ticket.status !== "closed" ? (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      type="text"
                      aria-label={`Reply to ticket ${ticket.ticketNumber}`}
                      placeholder="Add a follow-up note..."
                      value={replyDrafts[ticket.id] ?? ""}
                      onChange={(e) => onDraftChange(ticket.id, e.target.value)}
                      className="min-h-[44px] flex-1"
                    />
                    <SubmitButton
                      type="button"
                      variant="outline"
                      size="md"
                      isLoading={replyBusyId === ticket.id}
                      onClick={() => onSendReply(ticket.id)}
                      className="min-h-[44px] shrink-0"
                    >
                      <Send aria-hidden="true" className="size-4" />
                      <span>Send Reply</span>
                    </SubmitButton>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
