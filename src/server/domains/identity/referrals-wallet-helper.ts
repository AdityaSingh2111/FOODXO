// src/server/domains/identity/referrals-wallet-helper.ts
// Credits referrer promo wallet balance on qualifying delivery when wallet referral mode is active.
import "server-only";

import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";
import {
  creditWalletRpc,
  insertAuditLog,
  markReferralRewardedRepo,
} from "@/server/data/repositories";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Credits referral reward into referrer's promo wallet bucket and marks referral rewarded. */
export async function rewardReferrerViaWallet(input: {
  readonly svc: TypedSupabaseClient;
  readonly referralId: string;
  readonly referrerId: string;
  readonly refereeId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly rewardPaise: number;
  readonly promoExpiryDays: number;
}): Promise<boolean> {
  const expiresAt = new Date(
    Date.now() + Math.max(1, input.promoExpiryDays) * 86_400_000
  ).toISOString();

  const walletRes = await creditWalletRpc(input.svc, {
    userId: input.referrerId,
    bucket: "promo",
    sourceType: "referral_reward",
    amountPaise: input.rewardPaise,
    description: `Referral reward from order ${input.orderNumber}`,
    idempotencyKey: `wallet:referral:${input.referralId}`,
    orderId: input.orderId,
    expiresAt,
  });

  const updated = await markReferralRewardedRepo(input.svc, {
    referralId: input.referralId,
    qualifyingOrderId: input.orderId,
    rewardPromoId: null,
  });
  if (!updated) return false;

  await insertAuditLog(input.svc, {
    actorId: null,
    actorRole: "system",
    action: "referral.rewarded_wallet",
    entityType: "referrals",
    entityId: input.referralId,
    metadata: {
      referrer_id: input.referrerId,
      referee_id: input.refereeId,
      order_id: input.orderId,
      reward_paise: input.rewardPaise,
      wallet_transaction_id:
        typeof walletRes.transactionId === "string" ? walletRes.transactionId : null,
    },
  }).catch(() => undefined);

  await tryDispatchNotification(
    {
      userId: input.referrerId,
      category: "marketing",
      title: `You earned ${formatInrFromPaise(input.rewardPaise)} ${brandConfig.name} Credits!`,
      body: `Your invited friend's order was delivered. Credits were added to your ${brandConfig.name} Credits wallet.`,
      actionUrl: routes.customer.wallet,
      dedupeKey: `referral:rewarded:${input.referralId}`,
      metadata: { reward_paise: input.rewardPaise, expires_at: expiresAt },
      sendEmail: false,
    },
    { serviceClient: input.svc }
  );

  return true;
}
