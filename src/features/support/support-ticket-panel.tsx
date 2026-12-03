// src/features/support/support-ticket-panel.tsx
// Authenticated /support dispute desk enabling order/tiffin ticket submission and two-way replies.
"use client";

import { MessageSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  Input,
  SubmitButton,
  Textarea,
  toast,
} from "@/components/ui";
import { SupportTicketList } from "@/features/support/support-ticket-list";
import { SUPPORT_CATEGORIES, SUPPORT_CATEGORY_LABELS } from "@/lib/domain/support.types";
import {
  createSupportTicketAction,
  replySupportTicketAction,
} from "@/server/actions/support.actions";

import type {
  SupportCategory,
  SupportDeskContextView,
  SupportTicketView,
} from "@/lib/domain/support.types";

export interface SupportTicketPanelProps {
  readonly initialData: SupportDeskContextView;
}

/** Renders `"Report an Order or Tiffin Issue"` submission form and live support ticket threads. */
export function SupportTicketPanel({ initialData }: SupportTicketPanelProps) {
  const router = useRouter();
  const [tickets, setTickets] = useState<readonly SupportTicketView[]>(initialData.tickets);
  const [category, setCategory] = useState<SupportCategory>("order_delay");
  const [selectedLink, setSelectedLink] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Readonly<Record<string, string>>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);

  async function handleCreateTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setIsCreating(true);

    const linkedOption = initialData.linkOptions.find(
      (opt) => `${opt.type}:${opt.id}` === selectedLink
    );

    try {
      const res = await createSupportTicketAction({
        category,
        ...(linkedOption?.type === "order" ? { orderId: linkedOption.id } : {}),
        ...(linkedOption?.type === "subscription" ? { subscriptionId: linkedOption.id } : {}),
        subject,
        description,
      });
      if (!res.ok) {
        setFormError(res.error.message);
        toast.error(res.error.message);
        return;
      }

      setTickets((prev) => [res.data, ...prev]);
      setSubject("");
      setDescription("");
      setSelectedLink("");
      toast.success(`Support ticket ${res.data.ticketNumber} submitted.`);
      router.refresh();
    } catch {
      setFormError("Unable to submit your support request right now.");
    } finally {
      setIsCreating(false);
    }
  }

  async function handleSendReply(ticketId: string) {
    const body = (replyDrafts[ticketId] ?? "").trim();
    if (!body) return;
    setReplyBusyId(ticketId);

    try {
      const res = await replySupportTicketAction({ ticketId, body });
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }

      setTickets((prev) =>
        prev.map((t) => {
          if (t.id !== ticketId) return t;
          const msg = {
            id: res.data.id,
            senderRole: "customer" as const,
            body: res.data.body,
            createdAt: res.data.created_at,
          };
          return { ...t, messages: [...t.messages, msg] };
        })
      );
      setReplyDrafts((prev) => ({ ...prev, [ticketId]: "" }));
      toast.success("Reply sent to support team.");
      router.refresh();
    } catch {
      toast.error("Unable to send reply right now.");
    } finally {
      setReplyBusyId(null);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <Card>
        <CardHeader className="space-y-1">
          <div className="flex items-center gap-2">
            <MessageSquare aria-hidden="true" className="text-primary size-5" />
            <h2 className="font-display text-text-primary text-lg font-bold tracking-tight">
              Report an Order or Tiffin Issue
            </h2>
          </div>
          <CardDescription>
            Link your recent order or tiffin subscription for priority operations follow-up within
            24 hours.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={(e) => void handleCreateTicket(e)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="support-category"
                  className="text-text-primary block text-sm font-medium"
                >
                  Issue Category
                </label>
                <select
                  id="support-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportCategory)}
                  className="border-border-subtle bg-surface text-text-primary min-h-[44px] w-full rounded-[var(--radius-md)] border px-3 py-2 text-sm"
                >
                  {SUPPORT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {SUPPORT_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="support-target"
                  className="text-text-primary block text-sm font-medium"
                >
                  Related Order or Tiffin (Optional)
                </label>
                <select
                  id="support-target"
                  value={selectedLink}
                  onChange={(e) => setSelectedLink(e.target.value)}
                  className="border-border-subtle bg-surface text-text-primary min-h-[44px] w-full rounded-[var(--radius-md)] border px-3 py-2 text-sm"
                >
                  <option value="">General query (not order-specific)</option>
                  {initialData.linkOptions.map((opt) => (
                    <option key={`${opt.type}:${opt.id}`} value={`${opt.type}:${opt.id}`}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="support-subject"
                className="text-text-primary block text-sm font-medium"
              >
                Subject
              </label>
              <Input
                id="support-subject"
                type="text"
                required
                minLength={4}
                maxLength={160}
                placeholder="Brief summary of the issue"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="min-h-[44px]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="support-description"
                className="text-text-primary block text-sm font-medium"
              >
                Details
              </label>
              <Textarea
                id="support-description"
                required
                minLength={10}
                maxLength={2000}
                placeholder="Share order items, delivery details, or payment/refund questions..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {formError ? (
              <p role="alert" className="text-error text-xs font-medium">
                {formError}
              </p>
            ) : null}

            <SubmitButton
              size="lg"
              isLoading={isCreating}
              loadingText="Submitting ticket…"
              className="min-h-[48px] w-full sm:w-auto"
            >
              Submit Support Ticket
            </SubmitButton>
          </form>
        </CardContent>
      </Card>

      <SupportTicketList
        tickets={tickets}
        replyDrafts={replyDrafts}
        replyBusyId={replyBusyId}
        onDraftChange={(id, val) => setReplyDrafts((prev) => ({ ...prev, [id]: val }))}
        onSendReply={(id) => void handleSendReply(id)}
      />
    </div>
  );
}
