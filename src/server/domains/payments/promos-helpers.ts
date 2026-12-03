// src/server/domains/payments/promos-helpers.ts
// Pure discount calculator, normalized address hash fingerprinter, and promo row mapper.
import "server-only";

import { createHash } from "node:crypto";

import type { AdminPromoView } from "@/lib/domain/growth.types";
import type { Tables } from "@/server/data/database.types";

/** Builds a stable lowercase SHA-256 address fingerprint hash for first-order abuse defense. */
export function computeAddressFingerprintHash(address: {
  readonly line1: string;
  readonly line2?: string | null | undefined;
  readonly landmark?: string | null | undefined;
  readonly localityId: string;
  readonly pincode: string;
}): string {
  const norm = [
    address.localityId.trim().toLowerCase(),
    address.pincode.trim(),
    address.line1
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, ""),
    (address.line2 ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, ""),
    (address.landmark ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, ""),
  ].join("|");
  return createHash("sha256").update(norm).digest("hex");
}

/** Pure discount calculator aligned 1:1 with SQL `rpc_apply_promo_to_order`. */
export function calculatePromoDiscountPaise(
  promo: Pick<Tables<"promo_codes">, "discount_type" | "discount_value" | "max_discount_paise">,
  subtotalPaise: number
): number {
  const raw =
    promo.discount_type === "flat_paise"
      ? promo.discount_value
      : Math.round((subtotalPaise * promo.discount_value) / 10_000);
  const capped = promo.max_discount_paise !== null ? Math.min(raw, promo.max_discount_paise) : raw;
  return Math.max(0, Math.min(capped, subtotalPaise));
}

/** Converts a database `promo_codes` row into its admin view model. */
export function mapAdminPromoRow(row: Tables<"promo_codes">): AdminPromoView {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    discountType: row.discount_type === "percent_bps" ? "percent_bps" : "flat_paise",
    discountValue: row.discount_value,
    maxDiscountPaise: row.max_discount_paise,
    minOrderPaise: row.min_order_paise,
    firstOrderOnly: row.first_order_only,
    maxTotalRedemptions: row.max_total_redemptions,
    maxPerUser: row.max_per_user,
    redemptionCount: row.redemption_count,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}
