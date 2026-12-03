// src/server/data/repositories/support-queries.repo.ts
// Enriched ticket, message thread, and link-option query helpers for /support and /admin/support.
import "server-only";

import {
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
} from "@/lib/domain/support.types";
import { mapPostgresError } from "@/server/data/pg-error";

import type {
  AdminSupportTicketView,
  SupportCategory,
  SupportLinkOptionView,
  SupportPriority,
  SupportStatus,
  SupportTicketMessageView,
  SupportTicketView,
} from "@/lib/domain/support.types";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function parseCategory(raw: string): SupportCategory {
  return (SUPPORT_CATEGORIES as readonly string[]).includes(raw)
    ? (raw as SupportCategory)
    : "account_other";
}

function parseStatus(raw: string): SupportStatus {
  return (SUPPORT_STATUSES as readonly string[]).includes(raw) ? (raw as SupportStatus) : "open";
}

function parsePriority(raw: string): SupportPriority {
  return (SUPPORT_PRIORITIES as readonly string[]).includes(raw)
    ? (raw as SupportPriority)
    : "normal";
}

async function hydrateTickets(
  svc: TypedSupabaseClient,
  tickets: readonly Tables<"support_tickets">[]
): Promise<{
  readonly tickets: readonly SupportTicketView[];
  readonly namesByUserId: ReadonlyMap<string, string>;
}> {
  if (tickets.length === 0) {
    return { tickets: [], namesByUserId: new Map() };
  }

  const ticketIds = tickets.map((t) => t.id);
  const orderIds = [
    ...new Set(tickets.map((t) => t.order_id).filter((x): x is string => Boolean(x))),
  ];
  const subIds = [
    ...new Set(tickets.map((t) => t.subscription_id).filter((x): x is string => Boolean(x))),
  ];
  const userIds = [...new Set(tickets.map((t) => t.user_id))];

  const [messagesRes, ordersRes, subsRes, profilesRes] = await Promise.all([
    svc
      .from("support_ticket_messages")
      .select("*")
      .in("ticket_id", ticketIds)
      .order("created_at", { ascending: true }),
    orderIds.length > 0
      ? svc.from("orders").select("id, order_number").in("id", orderIds)
      : Promise.resolve({ data: [] as { id: string; order_number: string }[], error: null }),
    subIds.length > 0
      ? svc.from("tiffin_subscriptions").select("id, subscription_number").in("id", subIds)
      : Promise.resolve({ data: [] as { id: string; subscription_number: string }[], error: null }),
    svc.from("profiles").select("id, full_name").in("id", userIds),
  ]);

  if (messagesRes.error) {
    throw mapPostgresError(messagesRes.error, "Unable to load support ticket conversation thread.");
  }

  const msgsByTicket = new Map<string, SupportTicketMessageView[]>();
  for (const m of messagesRes.data ?? []) {
    const list = msgsByTicket.get(m.ticket_id) ?? [];
    const senderRole =
      m.sender_role === "admin" || m.sender_role === "chef" ? m.sender_role : "customer";
    list.push({
      id: m.id,
      senderRole,
      body: m.body,
      createdAt: m.created_at,
    });
    msgsByTicket.set(m.ticket_id, list);
  }

  const orderNumMap = new Map((ordersRes.data ?? []).map((o) => [o.id, o.order_number]));
  const subNumMap = new Map((subsRes.data ?? []).map((s) => [s.id, s.subscription_number]));
  const namesByUserId = new Map((profilesRes.data ?? []).map((p) => [p.id, p.full_name]));

  const views: SupportTicketView[] = tickets.map((t) => ({
    id: t.id,
    ticketNumber: t.ticket_number,
    category: parseCategory(t.category),
    subject: t.subject,
    description: t.description,
    status: parseStatus(t.status),
    priority: parsePriority(t.priority),
    orderId: t.order_id,
    orderNumber: t.order_id ? (orderNumMap.get(t.order_id) ?? null) : null,
    subscriptionId: t.subscription_id,
    subscriptionNumber: t.subscription_id ? (subNumMap.get(t.subscription_id) ?? null) : null,
    slaDueAt: t.sla_due_at,
    resolvedAt: t.resolved_at,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    messages: msgsByTicket.get(t.id) ?? [],
  }));

  return { tickets: views, namesByUserId };
}

/** Lists a signed-in user's recent orders and tiffins to link cleanly inside `/support`. */
export async function listCustomerSupportLinkOptionsRepo(
  db: TypedSupabaseClient,
  userId: string
): Promise<SupportLinkOptionView[]> {
  const [ordersRes, subsRes] = await Promise.all([
    db
      .from("orders")
      .select("id, order_number, status")
      .eq("customer_id", userId)
      .order("created_at", { ascending: false })
      .limit(12),
    db
      .from("tiffin_subscriptions")
      .select("id, subscription_number, status")
      .eq("customer_id", userId)
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  const options: SupportLinkOptionView[] = [];
  for (const o of ordersRes.data ?? []) {
    options.push({
      id: o.id,
      type: "order",
      referenceNumber: o.order_number,
      label: `Order ${o.order_number} (${o.status.replaceAll("_", " ")})`,
    });
  }
  for (const s of subsRes.data ?? []) {
    options.push({
      id: s.id,
      type: "subscription",
      referenceNumber: s.subscription_number,
      label: `Tiffin ${s.subscription_number} (${s.status.replaceAll("_", " ")})`,
    });
  }
  return options;
}

/** Lists a customer's own support tickets newest-first with message threads. */
export async function listUserSupportTicketsRepo(
  svc: TypedSupabaseClient,
  userId: string
): Promise<readonly SupportTicketView[]> {
  const { data, error } = await svc
    .from("support_tickets")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw mapPostgresError(error, "Unable to load your support tickets.");

  const { tickets } = await hydrateTickets(svc, data ?? []);
  return tickets;
}

/** Lists support tickets for `aal2` Admins ordered with open/in-progress tickets first by SLA deadline. */
export async function listAdminSupportTicketsRepo(
  svc: TypedSupabaseClient
): Promise<readonly AdminSupportTicketView[]> {
  const { data, error } = await svc
    .from("support_tickets")
    .select("*")
    .order("sla_due_at", { ascending: true })
    .limit(60);
  if (error) throw mapPostgresError(error, "Unable to load admin support queue.");

  const rawTickets = data ?? [];
  const { tickets, namesByUserId } = await hydrateTickets(svc, rawTickets);

  const enriched: AdminSupportTicketView[] = rawTickets.map((raw, idx) => ({
    ...tickets[idx]!,
    userId: raw.user_id,
    customerName: namesByUserId.get(raw.user_id) ?? "Customer",
  }));

  return enriched.sort((a, b) => {
    const aOpen = a.status === "open" || a.status === "in_progress" ? 0 : 1;
    const bOpen = b.status === "open" || b.status === "in_progress" ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return a.slaDueAt.localeCompare(b.slaDueAt);
  });
}
