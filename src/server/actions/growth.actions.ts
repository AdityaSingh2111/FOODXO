// src/server/actions/growth.actions.ts
// Server Actions for promo preview, aal2 promo management, referral code claims, and 1-tap reorder checks.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import { claimReferralCode } from "@/server/domains/identity/referrals.service";
import { buildVerifiedReorderCart } from "@/server/domains/orders/reorder.service";
import {
  createAdminPromo,
  previewPromoCode,
  toggleAdminPromoActive,
} from "@/server/domains/payments/promos.service";

import type {
  AdminPromoView,
  BuiltReorderCartResult,
  PromoPreviewResult,
} from "@/lib/domain/growth.types";
import type { AppResult } from "@/lib/errors/app-error";

/** Previews discount eligibility and server-computed INR paise savings for a promo code. */
export async function previewPromoCodeAction(
  input: unknown
): Promise<AppResult<PromoPreviewResult>> {
  return runServerAction(() => previewPromoCode(input));
}

/** Creates a new promo campaign strictly under `aal2` Admin authority. */
export async function adminCreatePromoAction(input: unknown): Promise<AppResult<AdminPromoView>> {
  return runServerAction(async () => {
    const created = await createAdminPromo(input);
    revalidatePath(routes.admin.promos);
    return created;
  });
}

/** Activates or pauses an existing promo campaign under `aal2` Admin authority. */
export async function adminTogglePromoAction(input: unknown): Promise<AppResult<AdminPromoView>> {
  return runServerAction(async () => {
    const updated = await toggleAdminPromoActive(input);
    revalidatePath(routes.admin.promos);
    return updated;
  });
}

/** Claims a friend's referral code for a brand-new customer before their first order. */
export async function claimReferralCodeAction(
  input: unknown
): Promise<AppResult<{ readonly referralCode: string; readonly status: "pending" }>> {
  return runServerAction(async () => {
    const claimed = await claimReferralCode(input);
    revalidatePath(routes.customer.settings);
    return claimed;
  });
}

/** Verifies live stock, active schedules, and chef vacations to reconstruct a 1-tap reorder cart. */
export async function buildReorderCartAction(
  orderId: string
): Promise<AppResult<BuiltReorderCartResult>> {
  return runServerAction(() => buildVerifiedReorderCart(orderId));
}
