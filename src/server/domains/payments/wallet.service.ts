// src/server/domains/payments/wallet.service.ts
// Business domain service for Platform Credits Wallet balances, passbook history,
// atomic checkout deduction/reversal, AAL2 goodwill grants, and promo expiry sweeps.
import "server-only";

import { randomUUID } from "node:crypto";

import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { formatInrFromPaise } from "@/lib/utils/money";
import { issueGoodwillCreditSchema, walletPassbookFilterSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  applyWalletToOrderRpc,
  creditWalletRpc,
  expireWalletPromoCreditsRpc,
  getNextExpiringPromoAt,
  getWalletAccountByUserId,
  listWalletTransactionsByUserId,
  releaseOrderWalletRpc,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";
import { getWalletRuntimeFlags } from "@/server/domains/operations/operations.service";

import type {
  WalletApplyResult,
  WalletBalanceSummary,
  WalletBucket,
  WalletDirection,
  WalletPassbookData,
  WalletSourceType,
  WalletTransactionItem,
} from "@/lib/domain/wallet.types";
import type { WalletTransactionRow } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface IssueGoodwillCreditResult {
  readonly transactionId: string;
  readonly customerId: string;
  readonly amountPaise: number;
  readonly balanceAfterPaise: number;
  readonly expiresAt: string;
  readonly idempotentReplay: boolean;
}

function mapTransactionRow(row: WalletTransactionRow): WalletTransactionItem {
  return {
    id: row.id,
    direction: row.direction as WalletDirection,
    bucket: row.bucket as WalletBucket,
    sourceType: row.source_type as WalletSourceType,
    amountPaise: row.amount_paise,
    remainingPaise: row.remaining_paise,
    balanceAfterPaise: row.balance_after_paise,
    orderId: row.order_id,
    subscriptionId: row.subscription_id,
    refundId: row.refund_id,
    description: row.description,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

async function buildUserWalletSummary(db: TypedSupabaseClient, userId: string) {
  const [flags, account, nextPromoExpiryAt] = await Promise.all([
    getWalletRuntimeFlags(db),
    getWalletAccountByUserId(db, userId),
    getNextExpiringPromoAt(db, userId),
  ]);
  const refundBalancePaise = account?.refund_balance_paise ?? 0;
  const promoBalancePaise = account?.promo_balance_paise ?? 0;
  return {
    flags,
    summary: {
      walletEnabled: flags.walletEnabled,
      refundBalancePaise,
      promoBalancePaise,
      availableBalancePaise: refundBalancePaise + promoBalancePaise,
      nextPromoExpiryAt,
    },
  };
}

/** Loads the authenticated user's current wallet balance split via RLS-enforced client. */
export async function getCurrentUserWalletSummary(
  client?: TypedSupabaseClient
): Promise<WalletBalanceSummary> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const { summary } = await buildUserWalletSummary(db, actor.userId);
  return summary;
}

/** Loads optional checkout wallet balance fail-closed so guest SSR or disabled flags stay safe. */
export async function getOptionalCheckoutWalletBalance(
  userId: string | null,
  client?: TypedSupabaseClient
): Promise<WalletBalanceSummary | null> {
  if (!userId) return null;
  try {
    const db = client ?? (await createServerSupabaseClient());
    const { summary } = await buildUserWalletSummary(db, userId);
    return summary.walletEnabled ? summary : null;
  } catch {
    return null;
  }
}

/** Loads the authenticated customer's `/wallet` passbook with optional filter tab (`all`/`credits`/`spent`). */
export async function getCustomerWalletPassbook(
  rawInput?: unknown,
  client?: TypedSupabaseClient
): Promise<WalletPassbookData> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const parsed = walletPassbookFilterSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid filter.");
  }

  const direction: WalletDirection | undefined =
    parsed.data.tab === "credits" ? "credit" : parsed.data.tab === "spent" ? "debit" : undefined;
  const [{ flags, summary }, rows] = await Promise.all([
    buildUserWalletSummary(db, actor.userId),
    listWalletTransactionsByUserId(db, actor.userId, {
      ...(direction ? { direction } : {}),
      limit: parsed.data.limit,
    }),
  ]);

  return {
    summary,
    promoExpiryDays: flags.promoExpiryDays,
    transactions: rows.map(mapTransactionRow),
  };
}

/** Atomically deducts promo-first wallet credits for an awaiting-payment order. */
export async function applyWalletCreditsToCheckoutOrder(input: {
  readonly orderId: string;
  readonly userId: string;
  readonly requestedPaise?: number | undefined;
}): Promise<WalletApplyResult> {
  const svc = createServiceRoleClient();
  const flags = await getWalletRuntimeFlags(svc);
  if (!flags.walletEnabled) {
    throw new AppError("VALIDATION_ERROR", `${brandConfig.name} Credits are currently disabled.`);
  }
  return applyWalletToOrderRpc(svc, input);
}

/** Releases reserved/applied wallet credits back to the customer when an order cancels/expires. */
export async function releaseOrderWalletCreditsIfApplied(
  orderId: string
): Promise<{ readonly promoReturnedPaise: number; readonly refundReturnedPaise: number }> {
  const svc = createServiceRoleClient();
  const raw = await releaseOrderWalletRpc(svc, orderId);
  return {
    promoReturnedPaise: Number(raw.promoReturnedPaise ?? 0),
    refundReturnedPaise: Number(raw.refundReturnedPaise ?? 0),
  };
}

/** Grants a capped expiring goodwill promo credit as an AAL2 admin, logged to audit_logs. */
export async function issueAdminGoodwillCredit(
  rawInput: unknown,
  client?: TypedSupabaseClient
): Promise<IssueGoodwillCreditResult> {
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client });
  const parsed = issueGoodwillCreditSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid goodwill credit request."
    );
  }

  const svc = createServiceRoleClient();
  const flags = await getWalletRuntimeFlags(svc);
  if (!flags.walletEnabled) {
    throw new AppError("VALIDATION_ERROR", `${brandConfig.name} Credits are currently disabled.`);
  }
  if (parsed.data.amountPaise > flags.maxGoodwillCreditPaise) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Goodwill credit exceeds configured ceiling of ${formatInrFromPaise(flags.maxGoodwillCreditPaise)}.`
    );
  }

  const expiresAt = new Date(Date.now() + flags.promoExpiryDays * 86_400_000).toISOString();
  const idempotencyKey =
    parsed.data.idempotencyKey ?? `goodwill:${parsed.data.customerId}:${randomUUID()}`;

  const res = await creditWalletRpc(svc, {
    userId: parsed.data.customerId,
    bucket: "promo",
    sourceType: "admin_goodwill",
    amountPaise: parsed.data.amountPaise,
    description: parsed.data.reason,
    idempotencyKey,
    orderId: parsed.data.orderId ?? null,
    expiresAt,
    actorId: actor.userId,
  });

  if (!Boolean(res.idempotentReplay)) {
    await tryDispatchNotification(
      {
        userId: parsed.data.customerId,
        category: "payment",
        title: `${brandConfig.name} Credits added`,
        body: `${formatInrFromPaise(parsed.data.amountPaise)} goodwill credit added to your ${brandConfig.name} Credits wallet: ${parsed.data.reason}`,
        actionUrl: routes.customer.wallet,
        dedupeKey: `wallet:goodwill:${idempotencyKey}`,
        metadata: {
          amount_paise: parsed.data.amountPaise,
          expires_at: expiresAt,
        },
      },
      { serviceClient: svc }
    );
  }

  return {
    transactionId: String(res.transactionId ?? ""),
    customerId: parsed.data.customerId,
    amountPaise: parsed.data.amountPaise,
    balanceAfterPaise: Number(res.balanceAfterPaise ?? 0),
    expiresAt,
    idempotentReplay: Boolean(res.idempotentReplay),
  };
}

/** Runs scheduled batch expiration of overdue FIFO promotional credit tranches. */
export async function expireDueWalletPromoCredits(
  batchLimit = 100
): Promise<{ readonly expiredCount: number; readonly expiredPaise: number }> {
  const svc = createServiceRoleClient();
  return expireWalletPromoCreditsRpc(svc, batchLimit);
}
