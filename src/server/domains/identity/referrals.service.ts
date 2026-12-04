// src/server/domains/identity/referrals.service.ts
// Anti-fraud referral code provisioning, new-user claim guards, and paid-order reward unlocking.
import "server-only";

import { randomBytes } from "node:crypto";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { formatInrFromPaise } from "@/lib/utils/money";
import { claimReferralCodeSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  createPromoCodeRepo,
  findProfileByReferralCodeRepo,
  getOrderByIdWithItems,
  getPaymentByOrderId,
  getProfileReferralCodeRepo,
  getReferralByRefereeRepo,
  hasUserPriorActiveOrPaidOrderRepo,
  insertAuditLog,
  insertReferralClaimRepo,
  listReferralsByReferrerRepo,
  listUserAssignedPromosRepo,
  markReferralRewardedRepo,
  setProfileReferralCodeRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { rewardReferrerViaWallet } from "@/server/domains/identity/referrals-wallet-helper";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";
import { getGrowthRuntimeFlags } from "@/server/domains/operations/operations.service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { UserReferralSnapshot } from "@/lib/domain/growth.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function generateRandomCode(prefix: string, hexLength: number): string {
  return `${prefix}${randomBytes(Math.ceil(hexLength / 2))
    .toString("hex")
    .slice(0, hexLength)
    .toUpperCase()}`;
}

/** Loads caller's shareable referral code, referral progress, and unlocked reward promo codes. */
export async function getCallerReferralSnapshot(options?: {
  readonly client?: TypedSupabaseClient;
  readonly serviceClient?: TypedSupabaseClient;
}): Promise<UserReferralSnapshot> {
  const db = options?.client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const svc = options?.serviceClient ?? createServiceRoleClient();

  const [existingCode, claimed, invited, assignedPromos, growthFlags] = await Promise.all([
    getProfileReferralCodeRepo(db, actor.userId),
    getReferralByRefereeRepo(db, actor.userId),
    listReferralsByReferrerRepo(db, actor.userId),
    listUserAssignedPromosRepo(db, actor.userId),
    getGrowthRuntimeFlags(db),
  ]);

  const referralCode =
    existingCode ??
    (await setProfileReferralCodeRepo(svc, actor.userId, generateRandomCode("REF", 7)));

  return {
    referralCode,
    hasClaimedReferral: Boolean(claimed),
    claimedCode: claimed?.referral_code ?? null,
    claimedStatus:
      claimed?.status === "rewarded" || claimed?.status === "rejected"
        ? claimed.status
        : claimed
          ? "pending"
          : null,
    totalInvitedCount: invited.length,
    rewardedCount: invited.filter((r) => r.status === "rewarded").length,
    rewardPaise: growthFlags.referralRewardPaise,
    minQualifyingOrderPaise: growthFlags.referralMinOrderPaise,
    earnedPromoCodes: assignedPromos.map((p) => ({
      code: p.code,
      discountPaise: p.discount_value,
      isActive: p.is_active,
      redemptionCount: p.redemption_count,
    })),
  };
}

/** Claims a friend's referral code strictly for new customers with zero prior active/paid orders. */
export async function claimReferralCode(
  input: unknown,
  options?: { readonly client?: TypedSupabaseClient; readonly serviceClient?: TypedSupabaseClient }
): Promise<{ readonly referralCode: string; readonly status: "pending" }> {
  const db = options?.client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `referrals:claim:user:${actor.userId}`, limit: 10, windowSeconds: 3600 },
    "Too many referral attempts. Please try again later."
  );

  const parsed = claimReferralCodeSchema.parse(input);
  const svc = options?.serviceClient ?? createServiceRoleClient();
  const referrer = await findProfileByReferralCodeRepo(svc, parsed.referralCode);
  if (!referrer) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Referral code was not found or belongs to an inactive account."
    );
  }
  if (referrer.id === actor.userId) {
    throw new AppError("VALIDATION_ERROR", "Self-referral is not permitted.");
  }

  const existingClaim = await getReferralByRefereeRepo(svc, actor.userId);
  if (existingClaim) {
    throw new AppError("CONFLICT", "A referral code has already been applied to your account.");
  }
  if (await hasUserPriorActiveOrPaidOrderRepo(svc, actor.userId)) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Referral codes can only be claimed before placing your first order."
    );
  }

  await insertReferralClaimRepo(svc, {
    referrerId: referrer.id,
    refereeId: actor.userId,
    referralCode: referrer.referral_code,
  });

  return { referralCode: referrer.referral_code, status: "pending" };
}

/** Unlocks a single-use reward promo for the referrer strictly after first delivered paid order. */
export async function qualifyAndRewardReferralForOrder(
  orderId: string,
  serviceClient?: TypedSupabaseClient
): Promise<{ readonly rewarded: boolean; readonly rewardCode?: string }> {
  try {
    const svc = serviceClient ?? createServiceRoleClient();
    const order = await getOrderByIdWithItems(svc, orderId);
    if (!order || (order.status !== "delivered" && order.status !== "completed")) {
      return { rewarded: false };
    }

    const payment = await getPaymentByOrderId(svc, order.id);
    if (!payment || payment.status !== "verified") {
      return { rewarded: false };
    }

    const growthFlags = await getGrowthRuntimeFlags(svc);
    if (order.grand_total_paise < growthFlags.referralMinOrderPaise) {
      return { rewarded: false };
    }

    const referral = await getReferralByRefereeRepo(svc, order.customer_id);
    if (!referral || referral.status !== "pending") {
      return { rewarded: false };
    }

    if (growthFlags.referralRewardToWallet === true) {
      const credited = await rewardReferrerViaWallet({
        svc,
        referralId: referral.id,
        referrerId: referral.referrer_id,
        refereeId: referral.referee_id,
        orderId: order.id,
        orderNumber: order.order_number,
        rewardPaise: growthFlags.referralRewardPaise,
        promoExpiryDays: growthFlags.walletPromoExpiryDays ?? 180,
      });
      return { rewarded: credited };
    }

    const rewardCode = generateRandomCode("RWD", 8);
    const createdPromo = await createPromoCodeRepo(svc, {
      code: rewardCode,
      title: `Referral reward (${formatInrFromPaise(growthFlags.referralRewardPaise)})`,
      description: `Earned when invited friend completed order ${order.order_number}.`,
      discountType: "flat_paise",
      discountValue: growthFlags.referralRewardPaise,
      minOrderPaise: growthFlags.referralMinOrderPaise,
      firstOrderOnly: false,
      assignedUserId: referral.referrer_id,
      maxTotalRedemptions: 1,
      maxPerUser: 1,
      createdBy: null,
    });

    const updated = await markReferralRewardedRepo(svc, {
      referralId: referral.id,
      qualifyingOrderId: order.id,
      rewardPromoId: createdPromo.id,
    });
    if (!updated) {
      return { rewarded: false };
    }

    await insertAuditLog(svc, {
      actorId: null,
      actorRole: "system",
      action: "referral.rewarded",
      entityType: "referrals",
      entityId: referral.id,
      metadata: {
        referrer_id: referral.referrer_id,
        referee_id: referral.referee_id,
        order_id: order.id,
        promo_code: rewardCode,
        reward_paise: growthFlags.referralRewardPaise,
      },
    }).catch(() => undefined);

    await tryDispatchNotification(
      {
        userId: referral.referrer_id,
        category: "marketing",
        title: `You earned ${formatInrFromPaise(growthFlags.referralRewardPaise)} — use code ${rewardCode}`,
        body: `Your invited friend's order was delivered. Apply ${rewardCode} at checkout for ${formatInrFromPaise(growthFlags.referralRewardPaise)} off!`,
        actionUrl: routes.customer.settings,
        dedupeKey: `referral:rewarded:${referral.id}`,
        metadata: { promo_code: rewardCode, reward_paise: growthFlags.referralRewardPaise },
        sendEmail: false,
      },
      { serviceClient: svc }
    );

    return { rewarded: true, rewardCode };
  } catch {
    return { rewarded: false };
  }
}
