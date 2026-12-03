// src/server/domains/settlements/payouts.service.ts
// Settlement engine computing chef unsettled earnings, AAL2 payout batches, ledger postings, and alerts.
import "server-only";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { formatInrFromPaise } from "@/lib/utils/money";
import { createKitchenPayoutBatchSchema, markKitchenPayoutPaidSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  createKitchenPayoutBatchRepo,
  fetchKitchenPayoutStateRepo,
  getKitchenByOwnerId,
  listAllKitchenPayoutStatesRepo,
  markKitchenPayoutPaidRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { Tables } from "@/server/data/database.types";
import type { KitchenPayoutComputedState } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";
import type {
  AdminPayoutOverviewView,
  ChefPayoutSummaryView,
  KitchenUnsettledSummaryView,
  PayoutBatchHistoryItemView,
} from "@/server/domains/settlements/payouts.types";

export type {
  AdminPayoutOverviewView,
  ChefPayoutSummaryView,
  KitchenUnsettledSummaryView,
  PayoutBatchHistoryItemView,
} from "@/server/domains/settlements/payouts.types";

function mapUnsettledView(state: KitchenPayoutComputedState): KitchenUnsettledSummaryView {
  return {
    kitchenId: state.kitchenId,
    kitchenName: state.kitchenName,
    commissionBps: state.commissionBps,
    eligibleOrderCount: state.summary.orderCount,
    eligibleSubscriptionCount: state.summary.subscriptionCount,
    grossPaise: state.summary.grossPaise,
    commissionPaise: state.summary.commissionPaise,
    gatewayFeeSharePaise: state.summary.gatewayFeeSharePaise,
    pendingClawbackPaise: state.summary.appliedClawbackPaise,
    netPayablePaise: state.summary.netPayablePaise,
  };
}

function mapBatchView(
  batch: Tables<"kitchen_payouts">,
  kitchenName: string
): PayoutBatchHistoryItemView {
  return {
    id: batch.id,
    kitchenId: batch.kitchen_id,
    kitchenName,
    periodStart: batch.period_start,
    periodEnd: batch.period_end,
    grossPaise: batch.gross_paise,
    commissionPaise: batch.commission_paise,
    adjustmentsPaise: batch.adjustments_paise,
    netPayoutPaise: batch.net_payout_paise,
    status: batch.status,
    utrReference: batch.utr_reference,
    paidAt: batch.paid_at,
    notes: batch.notes,
    createdAt: batch.created_at,
  };
}

/** Loads authenticated Chef's live unsettled earnings breakdown and historical payout batches. */
export async function getChefPayoutSummary(
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<ChefPayoutSummaryView | null> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });

  const kitchen = await getKitchenByOwnerId(db, actor.userId);
  if (!kitchen) return null;

  const svc = serviceClient ?? createServiceRoleClient();
  const state = await fetchKitchenPayoutStateRepo(svc, kitchen.id);
  if (!state) return null;

  return {
    kitchenId: state.kitchenId,
    kitchenName: state.kitchenName,
    commissionBps: state.commissionBps,
    totalPaidOutPaise: state.totalPaidOutPaise,
    unsettled: mapUnsettledView(state),
    batches: state.batches.map((batch) => mapBatchView(batch, state.kitchenName)),
  };
}

/** Lists unsettled kitchen payout balances and settlement batches for AAL2 Admin console. */
export async function listAdminPayoutOverview(
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<AdminPayoutOverviewView> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });

  const svc = serviceClient ?? createServiceRoleClient();
  const { states, recentBatches } = await listAllKitchenPayoutStatesRepo(svc);

  return {
    kitchens: states.map(mapUnsettledView),
    batches: recentBatches.map((b) => mapBatchView(b, b.kitchenName)),
  };
}

/** Creates an approved settlement payout batch locking eligible orders, tiffins, and clawbacks. */
export async function createKitchenPayoutBatch(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<PayoutBatchHistoryItemView> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  await enforceActionRateLimit(
    { key: `payouts:batch:admin:${actor.userId}`, limit: 20, windowSeconds: 300 },
    "Too many settlement batch requests. Please wait briefly."
  );

  const parsed = createKitchenPayoutBatchSchema.parse(input);
  const svc = serviceClient ?? createServiceRoleClient();
  const state = await fetchKitchenPayoutStateRepo(svc, parsed.kitchenId, {
    periodStart: parsed.periodStart,
    periodEnd: parsed.periodEnd,
  });

  if (!state) {
    throw new AppError("NOT_FOUND", "Target kitchen not found.");
  }

  if (state.orders.length === 0 && state.subscriptions.length === 0) {
    throw new AppError(
      "CONFLICT",
      "No unsettled verified orders or tiffin subscriptions exist in the selected period."
    );
  }

  let runningBalance = state.summary.availableBeforeClawbackPaise;
  const absorbedClawbacks: {
    readonly refundId: string;
    readonly referenceLabel: string;
    readonly amountPaise: number;
  }[] = [];

  for (const cb of state.clawbacks) {
    if (runningBalance <= 0) break;
    if (cb.clawbackPaise <= runningBalance) {
      absorbedClawbacks.push({
        refundId: cb.refundId,
        referenceLabel: cb.referenceLabel,
        amountPaise: cb.clawbackPaise,
      });
      runningBalance -= cb.clawbackPaise;
    }
  }

  const adjustmentsPaise = -absorbedClawbacks.reduce((s, c) => s + c.amountPaise, 0);
  const netPayoutPaise = Math.max(
    0,
    state.summary.grossPaise - state.summary.commissionPaise + adjustmentsPaise
  );

  const created = await createKitchenPayoutBatchRepo(svc, {
    kitchenId: state.kitchenId,
    adminId: actor.userId,
    periodStart: parsed.periodStart,
    periodEnd: parsed.periodEnd,
    grossPaise: state.summary.grossPaise,
    commissionPaise: state.summary.commissionPaise,
    adjustmentsPaise,
    netPayoutPaise,
    notes: parsed.notes,
    orders: state.orders.map((o) => ({ orderId: o.id, kitchenNetPaise: o.kitchenNetPaise })),
    subscriptions: state.subscriptions.map((s) => ({
      subscriptionId: s.id,
      kitchenNetPaise: s.kitchenNetPaise,
    })),
    clawbacks: absorbedClawbacks,
  });

  return mapBatchView(created, state.kitchenName);
}

/** Marks an approved payout batch `paid`, posts balanced ledger entries, and alerts the Chef. */
export async function markKitchenPayoutPaid(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<PayoutBatchHistoryItemView> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  await enforceActionRateLimit(
    { key: `payouts:paid:admin:${actor.userId}`, limit: 20, windowSeconds: 300 },
    "Too many payout disbursement requests. Please wait briefly."
  );

  const parsed = markKitchenPayoutPaidSchema.parse(input);
  const svc = serviceClient ?? createServiceRoleClient();
  const result = await markKitchenPayoutPaidRepo(svc, {
    payoutId: parsed.payoutId,
    adminId: actor.userId,
    bankReference: parsed.bankReference,
    notes: parsed.notes,
  });

  const ownerId = result.kitchenOwnerProfileId;
  if (ownerId) {
    const netLabel = formatInrFromPaise(result.batch.net_payout_paise);
    scheduleAfterTask(async () => {
      await tryDispatchNotification(
        {
          userId: ownerId,
          category: "payment",
          title: `Payout settled — ${netLabel}`,
          body: `Settlement ${result.batch.period_start} to ${result.batch.period_end} paid (UTR: ${parsed.bankReference}).`,
          actionUrl: routes.chef.payouts,
          dedupeKey: `chef-payout-paid:${result.batch.id}`,
          metadata: {
            payout_id: result.batch.id,
            net_payout_paise: result.batch.net_payout_paise,
            utr_reference: parsed.bankReference,
          },
          sendEmail: true,
          emailTemplateKey: "chef_payout_settled",
        },
        { serviceClient: svc }
      );
    });
  }

  return mapBatchView(result.batch, result.kitchenName);
}
