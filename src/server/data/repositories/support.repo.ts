// src/server/data/repositories/support.repo.ts
// Write repository creating support tickets, verifying entity ownership, appending replies, and updating status.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { mapPostgresError } from "@/server/data/pg-error";
import { insertAuditLog } from "@/server/data/repositories/operations.repo";

import type { SupportPriority, SupportStatus } from "@/lib/domain/support.types";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Verifies optional linked `orderId` or `subscriptionId` belongs to `userId` (unless AAL2 admin). */
export async function assertSupportTargetOwnershipRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly userId: string;
    readonly orderId?: string | undefined;
    readonly subscriptionId?: string | undefined;
    readonly isAal2Admin: boolean;
  }
): Promise<void> {
  if (input.orderId) {
    const { data: order, error } = await svc
      .from("orders")
      .select("id, customer_id")
      .eq("id", input.orderId)
      .maybeSingle();
    if (error) throw mapPostgresError(error, "Unable to verify linked order.");
    if (!order || (!input.isAal2Admin && order.customer_id !== input.userId)) {
      throw new AppError("FORBIDDEN", "Selected order was not found for your account.");
    }
  }

  if (input.subscriptionId) {
    const { data: sub, error } = await svc
      .from("tiffin_subscriptions")
      .select("id, customer_id")
      .eq("id", input.subscriptionId)
      .maybeSingle();
    if (error) throw mapPostgresError(error, "Unable to verify linked tiffin subscription.");
    if (!sub || (!input.isAal2Admin && sub.customer_id !== input.userId)) {
      throw new AppError("FORBIDDEN", "Selected subscription was not found for your account.");
    }
  }
}

/** Inserts a new support ticket, its initial message row, and an audit log entry. */
export async function createSupportTicketRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly ticketNumber: string;
    readonly userId: string;
    readonly senderRole: "customer" | "chef" | "admin";
    readonly category: string;
    readonly priority: SupportPriority;
    readonly subject: string;
    readonly description: string;
    readonly orderId?: string | undefined;
    readonly subscriptionId?: string | undefined;
  }
): Promise<Tables<"support_tickets">> {
  const { data: ticket, error: ticketErr } = await svc
    .from("support_tickets")
    .insert({
      ticket_number: input.ticketNumber,
      user_id: input.userId,
      order_id: input.orderId ?? null,
      subscription_id: input.subscriptionId ?? null,
      category: input.category,
      priority: input.priority,
      subject: input.subject,
      description: input.description,
      status: "open",
    })
    .select("*")
    .single();
  if (ticketErr) throw mapPostgresError(ticketErr, "Unable to create support ticket.");

  const { error: msgErr } = await svc.from("support_ticket_messages").insert({
    ticket_id: ticket.id,
    sender_id: input.userId,
    sender_role: input.senderRole,
    body: input.description,
  });
  if (msgErr) throw mapPostgresError(msgErr, "Unable to record initial support ticket message.");

  await insertAuditLog(svc, {
    actorId: input.userId,
    actorRole: input.senderRole,
    action: "support.ticket_created",
    entityType: "support_tickets",
    entityId: ticket.id,
    metadata: {
      ticket_number: ticket.ticket_number,
      category: ticket.category,
      priority: ticket.priority,
    },
  });

  return ticket;
}

/** Appends a verified owner/admin reply to a ticket and promotes `open` tickets to `in_progress` on admin reply. */
export async function appendSupportTicketReplyRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly ticketId: string;
    readonly actorId: string;
    readonly senderRole: "customer" | "chef" | "admin";
    readonly isAdminAal2: boolean;
    readonly body: string;
  }
): Promise<{
  readonly ticket: Tables<"support_tickets">;
  readonly message: Tables<"support_ticket_messages">;
}> {
  const { data: ticket, error: findErr } = await svc
    .from("support_tickets")
    .select("*")
    .eq("id", input.ticketId)
    .maybeSingle();
  if (findErr) throw mapPostgresError(findErr, "Unable to locate support ticket.");
  if (!ticket) throw new AppError("NOT_FOUND", "Support ticket not found.");

  if (!input.isAdminAal2 && ticket.user_id !== input.actorId) {
    throw new AppError("FORBIDDEN", "You do not have permission to reply to this ticket.");
  }

  const { data: message, error: msgErr } = await svc
    .from("support_ticket_messages")
    .insert({
      ticket_id: ticket.id,
      sender_id: input.actorId,
      sender_role: input.senderRole,
      body: input.body,
    })
    .select("*")
    .single();
  if (msgErr) throw mapPostgresError(msgErr, "Unable to post support reply.");

  const nextStatus = input.isAdminAal2 && ticket.status === "open" ? "in_progress" : ticket.status;
  const { data: updatedTicket } = await svc
    .from("support_tickets")
    .update({
      status: nextStatus,
      ...(input.isAdminAal2 && !ticket.assigned_admin_id
        ? { assigned_admin_id: input.actorId }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", ticket.id)
    .select("*")
    .single();

  return { ticket: updatedTicket ?? ticket, message };
}

/** Updates ticket workflow status as an AAL2 Admin and records an immutable audit log. */
export async function updateSupportTicketStatusRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly ticketId: string;
    readonly adminId: string;
    readonly status: SupportStatus;
  }
): Promise<Tables<"support_tickets">> {
  const resolvedAt =
    input.status === "resolved" || input.status === "closed" ? new Date().toISOString() : null;

  const { data: updated, error } = await svc
    .from("support_tickets")
    .update({
      status: input.status,
      assigned_admin_id: input.adminId,
      resolved_at: resolvedAt,
    })
    .eq("id", input.ticketId)
    .select("*")
    .maybeSingle();
  if (error) throw mapPostgresError(error, "Unable to update support ticket status.");
  if (!updated) throw new AppError("NOT_FOUND", "Support ticket not found.");

  await insertAuditLog(svc, {
    actorId: input.adminId,
    actorRole: "admin",
    action: "admin.support.status_updated",
    entityType: "support_tickets",
    entityId: updated.id,
    metadata: { ticket_number: updated.ticket_number, status: updated.status },
  });

  return updated;
}
