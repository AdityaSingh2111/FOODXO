// src/server/domains/payments/promos.service.ts
// Server-authoritative promo validation, anti-fraud address fingerprinting, and AAL2 promo management.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import {
  createAdminPromoSchema,
  previewPromoSchema,
  promoCodeStringSchema,
  toggleAdminPromoSchema,
} from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  applyPromoToOrderRpcRepo,
  countUserActivePromoRedemptionsRepo,
  createPromoCodeRepo,
  getPromoCodeByCodeRepo,
  hasAddressFingerprintPromoRedemptionRepo,
  hasUserPriorActiveOrPaidOrderRepo,
  insertAuditLog,
  listAdminPromosRepo,
  listAddresses,
  toggleAdminPromoActiveRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import {
  calculatePromoDiscountPaise,
  computeAddressFingerprintHash,
  mapAdminPromoRow,
} from "@/server/domains/payments/promos-helpers";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { AdminPromoView, PromoPreviewResult } from "@/lib/domain/growth.types";
import type { ApplyPromoRpcResult } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export { calculatePromoDiscountPaise, computeAddressFingerprintHash };

/** Validates promo eligibility, user & address anti-fraud checks, and returns server preview savings. */
export async function previewPromoCode(
  input: unknown,
  options?: { readonly client?: TypedSupabaseClient; readonly serviceClient?: TypedSupabaseClient }
): Promise<PromoPreviewResult> {
  const db = options?.client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `promo:preview:user:${actor.userId}`, limit: 20, windowSeconds: 300 },
    "Too many promo checks. Please wait a few minutes before trying again."
  );

  const parsed = previewPromoSchema.parse(input);
  const svc = options?.serviceClient ?? createServiceRoleClient();
  const promo = await getPromoCodeByCodeRepo(svc, parsed.code);

  if (!promo || !promo.is_active) {
    throw new AppError("VALIDATION_ERROR", "Promo code is invalid or no longer active.");
  }
  const nowMs = Date.now();
  if (
    Date.parse(promo.starts_at) > nowMs ||
    (promo.ends_at && Date.parse(promo.ends_at) <= nowMs)
  ) {
    throw new AppError("VALIDATION_ERROR", "This promo code has expired or is not active yet.");
  }
  if (promo.assigned_user_id && promo.assigned_user_id !== actor.userId) {
    throw new AppError("FORBIDDEN", "This reward code is reserved for another account.");
  }
  if (parsed.subtotalPaise < promo.min_order_paise) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Add at least ₹${Math.ceil((promo.min_order_paise - parsed.subtotalPaise) / 100)} more to unlock ${promo.code}.`
    );
  }
  if (
    promo.max_total_redemptions !== null &&
    promo.redemption_count >= promo.max_total_redemptions
  ) {
    throw new AppError("CONFLICT", "This promo code has reached its redemption limit.");
  }

  const usedCount = await countUserActivePromoRedemptionsRepo(svc, promo.id, actor.userId);
  if (usedCount >= promo.max_per_user) {
    throw new AppError("CONFLICT", "You have already redeemed this promo code.");
  }

  if (promo.first_order_only) {
    if (await hasUserPriorActiveOrPaidOrderRepo(svc, actor.userId)) {
      throw new AppError("VALIDATION_ERROR", `${promo.code} is valid strictly on first orders.`);
    }
    if (parsed.addressId) {
      const addresses = await listAddresses(db, actor.userId);
      const selected = addresses.find((a) => a.id === parsed.addressId);
      if (selected) {
        const addrHash = computeAddressFingerprintHash({
          line1: selected.line1,
          line2: selected.line2,
          landmark: selected.landmark,
          localityId: selected.locality_id,
          pincode: selected.pincode,
        });
        if (await hasAddressFingerprintPromoRedemptionRepo(svc, promo.id, addrHash)) {
          throw new AppError(
            "VALIDATION_ERROR",
            "This first-order offer was already redeemed at this delivery address."
          );
        }
      }
    }
  }

  const discountPaise = calculatePromoDiscountPaise(promo, parsed.subtotalPaise);
  return { code: promo.code, title: promo.title, discountPaise };
}

/** Applies a validated promo code atomically to a freshly created awaiting-payment order. */
export async function applyPromoCodeToCheckoutOrder(
  input: {
    readonly orderId: string;
    readonly userId: string;
    readonly promoCode: string;
    readonly addressFingerprintHash?: string | undefined;
  },
  serviceClient?: TypedSupabaseClient
): Promise<ApplyPromoRpcResult> {
  const svc = serviceClient ?? createServiceRoleClient();
  const normalizedCode = promoCodeStringSchema.parse(input.promoCode);
  return applyPromoToOrderRpcRepo(svc, {
    orderId: input.orderId,
    userId: input.userId,
    promoCode: normalizedCode,
    addressFingerprintHash: input.addressFingerprintHash,
  });
}

/** Lists all promos for the `aal2` `/admin/promos` dashboard. */
export async function listAdminPromos(client?: TypedSupabaseClient): Promise<AdminPromoView[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const rows = await listAdminPromosRepo(db);
  return rows.map(mapAdminPromoRow);
}

/** Creates a public promo campaign under `aal2` Admin authority and logs audit entry. */
export async function createAdminPromo(
  input: unknown,
  options?: { readonly client?: TypedSupabaseClient; readonly serviceClient?: TypedSupabaseClient }
): Promise<AdminPromoView> {
  const db = options?.client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const parsed = createAdminPromoSchema.parse(input);

  const created = await createPromoCodeRepo(db, {
    code: parsed.code,
    title: parsed.title,
    description: parsed.description,
    discountType: parsed.discountType,
    discountValue: parsed.discountValue,
    maxDiscountPaise: parsed.maxDiscountPaise,
    minOrderPaise: parsed.minOrderPaise,
    firstOrderOnly: parsed.firstOrderOnly,
    maxTotalRedemptions: parsed.maxTotalRedemptions,
    maxPerUser: parsed.maxPerUser,
    endsAt: parsed.endsAt,
    createdBy: actor.userId,
  });

  const svc = options?.serviceClient ?? createServiceRoleClient();
  await insertAuditLog(svc, {
    actorId: actor.userId,
    actorRole: "admin",
    action: "admin.promo.created",
    entityType: "promo_codes",
    entityId: created.id,
    metadata: { code: created.code, discount_type: created.discount_type },
  }).catch(() => undefined);

  return mapAdminPromoRow(created);
}

/** Toggles promo active status under `aal2` Admin governance. */
export async function toggleAdminPromoActive(
  input: unknown,
  options?: { readonly client?: TypedSupabaseClient; readonly serviceClient?: TypedSupabaseClient }
): Promise<AdminPromoView> {
  const db = options?.client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const parsed = toggleAdminPromoSchema.parse(input);
  const updated = await toggleAdminPromoActiveRepo(db, parsed.promoId, parsed.isActive);

  const svc = options?.serviceClient ?? createServiceRoleClient();
  await insertAuditLog(svc, {
    actorId: actor.userId,
    actorRole: "admin",
    action: parsed.isActive ? "admin.promo.activated" : "admin.promo.paused",
    entityType: "promo_codes",
    entityId: updated.id,
    metadata: { code: updated.code, is_active: parsed.isActive },
  }).catch(() => undefined);

  return mapAdminPromoRow(updated);
}
