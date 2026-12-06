// src/server/domains/operations/ops-alerts-cron.service.ts
// Periodic operational SLA escalation (support & unverified UTRs) and daily IST ops digest cron.
import "server-only";

import { routes } from "@/config/routes";
import { getIstDateString, getIstMinutesSinceMidnight } from "@/lib/utils/time";
import {
  countFailedOutboxJobsRepo,
  countNewProfilesSinceRepo,
  getAdminDailyOpsSummary,
  listOverdueOpenSupportTicketsRepo,
  listStaleSubmittedOrderPaymentsRepo,
  listStaleSubmittedSubscriptionUtrsRepo,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { dispatchToActiveAdmins } from "@/server/domains/notifications/notification-bus.service";
import { getOpsAlertRuntimeFlags } from "@/server/domains/operations/operations.service";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface OpsAlertsSweepSummary {
  readonly overdueSupportAlerted: number;
  readonly staleOrderUtrsAlerted: number;
  readonly staleSubUtrsAlerted: number;
  readonly dailyDigestSent: boolean;
}

// 21:00–21:30 IST evening operational digest window.
const DAILY_DIGEST_START_MINS = 21 * 60;
const DAILY_DIGEST_END_MINS = 21 * 60 + 30;

/** Evaluates whether `now` falls inside the daily IST evening ops digest window (`21:00-21:30 IST`). */
export function isDailyOpsDigestWindowIst(now: Date = new Date()): boolean {
  const mins = getIstMinutesSinceMidnight(now);
  return mins >= DAILY_DIGEST_START_MINS && mins <= DAILY_DIGEST_END_MINS;
}

/**
 * Runs bounded operational SLA checks (overdue support tickets + aging unverified UTRs)
 * and dispatches the once-daily IST ops digest (including 24h new user registrations).
 */
export async function runOpsAlertsAndDigestCron(options?: {
  readonly now?: Date | undefined;
  readonly serviceClient?: TypedSupabaseClient | undefined;
}): Promise<OpsAlertsSweepSummary> {
  const svc = options?.serviceClient ?? createServiceRoleClient();
  const now = options?.now ?? new Date();
  const flags = await getOpsAlertRuntimeFlags(svc).catch(() => ({
    lowRatingAlertThreshold: 2,
    utrVerificationSlaMinutes: 10,
    demandMilestoneThreshold: 10,
    dailyDigestEnabled: true,
  }));

  const nowIso = now.toISOString();
  const utrCutoffIso = new Date(
    now.getTime() - flags.utrVerificationSlaMinutes * 60_000
  ).toISOString();

  const [overdueTickets, staleOrderUtrs, staleSubUtrs] = await Promise.all([
    listOverdueOpenSupportTicketsRepo(svc, nowIso, 20).catch(() => []),
    listStaleSubmittedOrderPaymentsRepo(svc, utrCutoffIso, 20).catch(() => []),
    listStaleSubmittedSubscriptionUtrsRepo(svc, utrCutoffIso, 20).catch(() => []),
  ]);

  let overdueSupportAlerted = 0;
  for (const ticket of overdueTickets) {
    const count = await dispatchToActiveAdmins(
      {
        category: "admin",
        severity: "action_required",
        title: `Support SLA breached — ${ticket.ticket_number}`,
        body: `[${ticket.priority.toUpperCase()}] "${ticket.subject}" passed its SLA due time.`,
        actionUrl: routes.admin.support,
        dedupeKey: `support-sla:admin:${ticket.id}`,
        metadata: { ticket_id: ticket.id, ticket_number: ticket.ticket_number },
      },
      { serviceClient: svc }
    );
    if (count > 0) overdueSupportAlerted += 1;
  }

  let staleOrderUtrsAlerted = 0;
  for (const pay of staleOrderUtrs) {
    const utrTail = pay.submitted_utr ? pay.submitted_utr.slice(-4) : "pending";
    const count = await dispatchToActiveAdmins(
      {
        category: "payment",
        severity: "action_required",
        title: `Unverified UTR aging > ${String(flags.utrVerificationSlaMinutes)}m`,
        body: `Order payment UTR ending ${utrTail} is still awaiting verification before order expiry.`,
        actionUrl: routes.admin.payments,
        dedupeKey: `utr-sla:admin:${pay.id}`,
        metadata: { payment_id: pay.id, order_id: pay.order_id },
      },
      { serviceClient: svc }
    );
    if (count > 0) staleOrderUtrsAlerted += 1;
  }

  let staleSubUtrsAlerted = 0;
  for (const sub of staleSubUtrs) {
    const utrTail = sub.upi_utr ? sub.upi_utr.slice(-4) : "pending";
    const count = await dispatchToActiveAdmins(
      {
        category: "subscription",
        severity: "action_required",
        title: `Tiffin UTR aging > ${String(flags.utrVerificationSlaMinutes)}m — ${sub.subscription_number}`,
        body: `Subscription ${sub.subscription_number} UTR ending ${utrTail} is awaiting verification.`,
        actionUrl: routes.admin.payments,
        dedupeKey: `sub-utr-sla:admin:${sub.id}`,
        metadata: { subscription_id: sub.id, subscription_number: sub.subscription_number },
      },
      { serviceClient: svc }
    );
    if (count > 0) staleSubUtrsAlerted += 1;
  }

  let dailyDigestSent = false;
  if (flags.dailyDigestEnabled && isDailyOpsDigestWindowIst(now)) {
    const istDate = getIstDateString(now);
    const since24hIso = new Date(now.getTime() - 24 * 60 * 60_000).toISOString();
    const [summary, newUsers24h, failedOutbox] = await Promise.all([
      getAdminDailyOpsSummary(svc, istDate),
      countNewProfilesSinceRepo(svc, since24hIso).catch(() => 0),
      countFailedOutboxJobsRepo(svc).catch(() => 0),
    ]);

    const pendingUtrs = summary.pendingOrderUtrs + summary.pendingSubscriptionUtrs;
    const pendingKyc = summary.pendingPartnerApplications + summary.pendingVerificationRequests;
    const body = [
      `New users (24h): ${String(newUsers24h)}`,
      `Today orders: ${String(summary.todaySingleOrders)} single, ${String(summary.todayMealsDelivered)}/${String(summary.todayMealsScheduled)} tiffin meals`,
      `Pending queues: ${String(pendingUtrs)} UTRs, ${String(pendingKyc)} KYC, ${String(summary.pendingRefunds)} refunds`,
      `Failures: ${String(summary.failedWebhookCount ?? 0)} webhooks, ${String(failedOutbox)} outbox DLQ`,
    ].join(" | ");

    const dispatched = await dispatchToActiveAdmins(
      {
        category: "admin",
        severity: "info",
        sendEmail: true,
        title: `Daily IST Ops Digest — ${istDate}`,
        body,
        actionUrl: routes.admin.dashboard,
        dedupeKey: `ops-digest:admin:${istDate}`,
        metadata: {
          ist_date: istDate,
          new_users_24h: newUsers24h,
          today_single_orders: summary.todaySingleOrders,
          pending_utrs: pendingUtrs,
          pending_kyc: pendingKyc,
          pending_refunds: summary.pendingRefunds,
        },
      },
      { serviceClient: svc }
    );
    dailyDigestSent = dispatched > 0;
  }

  return {
    overdueSupportAlerted,
    staleOrderUtrsAlerted,
    staleSubUtrsAlerted,
    dailyDigestSent,
  };
}
