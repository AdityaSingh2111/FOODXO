// src/server/domains/operations/support.service.ts
// Authenticated customer dispute ticket submission, thread replies, and AAL2 Admin resolution workflows.
import "server-only";

import { randomInt } from "node:crypto";

import { routes } from "@/config/routes";
import { getIstDateString } from "@/lib/utils/time";
import {
  createSupportTicketSchema,
  replySupportTicketSchema,
  updateSupportTicketStatusSchema,
} from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  appendSupportTicketReplyRepo,
  assertSupportTargetOwnershipRepo,
  createSupportTicketRepo,
  listAdminSupportTicketsRepo,
  listCustomerSupportLinkOptionsRepo,
  listUserSupportTicketsRepo,
  updateSupportTicketStatusRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import {
  dispatchToActiveAdmins,
  tryDispatchNotification,
} from "@/server/domains/notifications/notification-bus.service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type {
  AdminSupportTicketView,
  SupportDeskContextView,
  SupportPriority,
  SupportTicketView,
} from "@/lib/domain/support.types";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function generateSupportTicketNumber(): string {
  const datePart = getIstDateString().replaceAll("-", "");
  const randPart = String(randomInt(1000, 10000));
  return `SUP-${datePart}-${randPart}`;
}

function resolvePriority(category: string): SupportPriority {
  return category === "payment_refund" || category === "order_delay" ? "urgent" : "normal";
}

/** Loads order/tiffin options and live support tickets for the authenticated caller's `/support` view. */
export async function getAuthorizedSupportDeskData(
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<SupportDeskContextView> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const svc = serviceClient ?? createServiceRoleClient();

  const [linkOptions, tickets] = await Promise.all([
    listCustomerSupportLinkOptionsRepo(db, actor.userId),
    listUserSupportTicketsRepo(svc, actor.userId),
  ]);

  return { linkOptions, tickets };
}

/** Creates an order- or tiffin-linked support ticket with rate limits and instant Admin notification. */
export async function createSupportTicket(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<SupportTicketView> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `support:create:user:${actor.userId}`, limit: 5, windowSeconds: 3600 },
    "You have reached the hourly limit for new support tickets. Please wait before opening another."
  );

  const parsed = createSupportTicketSchema.parse(input);
  const svc = serviceClient ?? createServiceRoleClient();
  const isAal2Admin = actor.roles.includes("admin") && actor.aal === "aal2";
  const senderRole = isAal2Admin ? "admin" : actor.roles.includes("chef") ? "chef" : "customer";

  await assertSupportTargetOwnershipRepo(svc, {
    userId: actor.userId,
    orderId: parsed.orderId,
    subscriptionId: parsed.subscriptionId,
    isAal2Admin,
  });

  const ticket = await createSupportTicketRepo(svc, {
    ticketNumber: generateSupportTicketNumber(),
    userId: actor.userId,
    senderRole,
    category: parsed.category,
    priority: resolvePriority(parsed.category),
    subject: parsed.subject,
    description: parsed.description,
    orderId: parsed.orderId,
    subscriptionId: parsed.subscriptionId,
  });

  await dispatchToActiveAdmins(
    {
      category: "admin",
      severity: "action_required",
      title: `New support ticket — ${ticket.ticket_number}`,
      body: `[${ticket.priority.toUpperCase()}] ${ticket.subject}`,
      actionUrl: routes.admin.support,
      dedupeKey: `support:created:${ticket.id}`,
      metadata: { ticket_id: ticket.id, ticket_number: ticket.ticket_number },
    },
    { serviceClient: svc }
  );

  const hydrated = await listUserSupportTicketsRepo(svc, actor.userId);
  const matched = hydrated.find((entry) => entry.id === ticket.id);
  if (matched) return matched;

  return {
    id: ticket.id,
    ticketNumber: ticket.ticket_number,
    category: parsed.category,
    subject: ticket.subject,
    description: ticket.description,
    status: "open",
    priority: resolvePriority(parsed.category),
    orderId: ticket.order_id,
    orderNumber: null,
    subscriptionId: ticket.subscription_id,
    subscriptionNumber: null,
    slaDueAt: ticket.sla_due_at,
    resolvedAt: null,
    createdAt: ticket.created_at,
    updatedAt: ticket.updated_at,
    messages: [
      { id: ticket.id, senderRole, body: ticket.description, createdAt: ticket.created_at },
    ],
  };
}

/** Appends a reply from the owning user or an `aal2` admin and notifies the counterpart. */
export async function replySupportTicket(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<Tables<"support_ticket_messages">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `support:reply:user:${actor.userId}`, limit: 20, windowSeconds: 600 },
    "Too many support replies sent rapidly. Please wait a few minutes."
  );

  const parsed = replySupportTicketSchema.parse(input);
  const svc = serviceClient ?? createServiceRoleClient();
  const isAdminAal2 = actor.roles.includes("admin") && actor.aal === "aal2";
  const senderRole = isAdminAal2 ? "admin" : actor.roles.includes("chef") ? "chef" : "customer";

  const { ticket, message } = await appendSupportTicketReplyRepo(svc, {
    ticketId: parsed.ticketId,
    actorId: actor.userId,
    senderRole,
    isAdminAal2,
    body: parsed.body,
  });

  if (isAdminAal2 && ticket.user_id !== actor.userId) {
    await tryDispatchNotification(
      {
        userId: ticket.user_id,
        category: "system",
        title: `Support reply — ${ticket.ticket_number}`,
        body: parsed.body.slice(0, 200),
        actionUrl: routes.public.support,
        dedupeKey: `support:reply:${message.id}`,
        metadata: { ticket_id: ticket.id, ticket_number: ticket.ticket_number },
        sendEmail: true,
        emailTemplateKey: "support_ticket_reply",
      },
      { serviceClient: svc }
    );
  } else if (!isAdminAal2) {
    await dispatchToActiveAdmins(
      {
        category: "admin",
        severity: "action_required",
        title: `Customer replied on ${ticket.ticket_number}`,
        body: parsed.body.slice(0, 200),
        actionUrl: routes.admin.support,
        dedupeKey: `support:reply:${message.id}`,
      },
      { serviceClient: svc }
    );
  }

  return message;
}

/** Lists all customer support tickets for `aal2` Ops Admins ordered by SLA due timestamp. */
export async function listAdminSupportQueue(
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<readonly AdminSupportTicketView[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const svc = serviceClient ?? createServiceRoleClient();
  return listAdminSupportTicketsRepo(svc);
}

/** Transitions a support ticket workflow status under `aal2` Admin authorisation and notifies owner. */
export async function updateSupportTicketStatus(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<Tables<"support_tickets">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const parsed = updateSupportTicketStatusSchema.parse(input);
  const svc = serviceClient ?? createServiceRoleClient();
  const updated = await updateSupportTicketStatusRepo(svc, {
    ticketId: parsed.ticketId,
    adminId: actor.userId,
    status: parsed.status,
  });

  await tryDispatchNotification(
    {
      userId: updated.user_id,
      category: "system",
      title: `Support ticket ${updated.status.replaceAll("_", " ")} — ${updated.ticket_number}`,
      body: `Your support request "${updated.subject}" was marked ${updated.status.replaceAll("_", " ")}.`,
      actionUrl: routes.public.support,
      dedupeKey: `support:status:${updated.id}:${updated.status}`,
    },
    { serviceClient: svc }
  );

  return updated;
}
