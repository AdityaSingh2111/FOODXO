// src/server/domains/engagement/reviews.service.ts
// Verified-buyer kitchen review submission, single chef reply, aal2 moderation, and cache invalidation.
import "server-only";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import {
  moderateKitchenReviewSchema,
  replyKitchenReviewSchema,
  submitKitchenReviewSchema,
  uuidSchema,
} from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import { revalidatePublicKitchens } from "@/server/cache/catalog-cache";
import {
  getApprovedKitchenById,
  getKitchenByOwnerId,
  getKitchenOwnerProfileId,
  getKitchenReviewByIdRepo,
  getKitchenReviewByOrderIdRepo,
  getKitchenSlugById,
  getOrderByIdWithItems,
  insertAuditLog,
  insertKitchenReviewRepo,
  listKitchenReviewsForModerationRepo,
  saveChefReviewReplyRepo,
  setKitchenReviewHiddenRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import {
  dispatchToActiveAdmins,
  tryDispatchNotification,
} from "@/server/domains/notifications/notification-bus.service";
import { getOpsAlertRuntimeFlags } from "@/server/domains/operations/operations.service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { PublicKitchenReviewView } from "@/lib/domain/growth.types";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Loads the caller's review for `orderId` after verifying order ownership, or `null`. */
export async function getCustomerOrderReview(
  orderId: string,
  client?: TypedSupabaseClient,
  authorizedOrder?: { readonly id: string; readonly customer_id: string }
): Promise<Tables<"kitchen_reviews"> | null> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const validOrderId = uuidSchema.parse(orderId);
  if (authorizedOrder && authorizedOrder.id !== validOrderId) {
    return null;
  }
  const order = authorizedOrder ?? (await getOrderByIdWithItems(db, validOrderId));
  if (!order || order.customer_id !== actor.userId) return null;
  return getKitchenReviewByOrderIdRepo(db, validOrderId);
}

/** Submits a verified 1–5 star buyer review strictly for the caller's delivered/completed order. */
export async function submitOrderReview(
  input: unknown,
  options?: { readonly client?: TypedSupabaseClient; readonly serviceClient?: TypedSupabaseClient }
): Promise<Tables<"kitchen_reviews">> {
  const db = options?.client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `reviews:submit:user:${actor.userId}`, limit: 10, windowSeconds: 3600 },
    "Too many review submissions recently. Please wait before submitting another."
  );

  const parsed = submitKitchenReviewSchema.parse(input);
  const order = await getOrderByIdWithItems(db, parsed.orderId);
  if (!order || order.customer_id !== actor.userId) {
    throw new AppError("FORBIDDEN", "Only the customer who placed this order may review it.");
  }
  if (order.status !== "delivered" && order.status !== "completed") {
    throw new AppError("INVALID_STATE_TRANSITION", "You can rate orders after delivery completes.");
  }

  const existing = await getKitchenReviewByOrderIdRepo(db, order.id);
  if (existing) {
    throw new AppError("CONFLICT", "You have already submitted a review for this order.");
  }

  const created = await insertKitchenReviewRepo(db, {
    orderId: order.id,
    kitchenId: order.kitchen_id,
    customerId: actor.userId,
    rating: parsed.rating,
    tags: parsed.tags,
    comment: parsed.comment,
  });

  const svc = options?.serviceClient ?? createServiceRoleClient();
  const [slug, owner] = await Promise.all([
    getKitchenSlugById(svc, order.kitchen_id).catch(() => null),
    getKitchenOwnerProfileId(svc, order.kitchen_id).catch(() => null),
  ]);
  revalidatePublicKitchens(slug ?? undefined);

  if (owner) {
    await tryDispatchNotification(
      {
        userId: owner.ownerProfileId,
        category: "order",
        title: `New ${String(parsed.rating)}-star review for ${owner.displayName}`,
        body: parsed.comment
          ? `Verified customer feedback: "${parsed.comment.slice(0, 120)}"`
          : `A verified buyer rated order ${order.order_number} ${String(parsed.rating)}/5.`,
        actionUrl: slug ? routes.public.kitchen(slug) : routes.chef.orders,
        dedupeKey: `review:new:${created.id}`,
        metadata: { review_id: created.id, rating: parsed.rating },
      },
      { serviceClient: svc }
    );
  }

  const alertFlags = await getOpsAlertRuntimeFlags(svc).catch(() => ({
    lowRatingAlertThreshold: 2,
  }));
  if (parsed.rating <= alertFlags.lowRatingAlertThreshold) {
    await dispatchToActiveAdmins(
      {
        category: "admin",
        severity: "action_required",
        title: `Low ${String(parsed.rating)}-star review — ${order.order_number}`,
        body: parsed.comment
          ? `${owner?.displayName ?? "Kitchen"} received a ${String(parsed.rating)}/5 rating: "${parsed.comment.slice(0, 140)}"`
          : `${owner?.displayName ?? "Kitchen"} received a ${String(parsed.rating)}/5 rating on order ${order.order_number}.`,
        actionUrl: slug ? routes.public.kitchen(slug) : routes.admin.dashboard,
        dedupeKey: `review:low:admin:${created.id}`,
        metadata: { review_id: created.id, order_id: order.id, rating: parsed.rating },
      },
      { serviceClient: svc }
    );
  }

  return created;
}

/** Saves a single public chef reply onto a verified review belonging to the chef's kitchen. */
export async function replyToKitchenReview(
  input: unknown,
  options?: { readonly client?: TypedSupabaseClient; readonly serviceClient?: TypedSupabaseClient }
): Promise<Tables<"kitchen_reviews">> {
  const db = options?.client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });
  const parsed = replyKitchenReviewSchema.parse(input);

  const kitchen = await getKitchenByOwnerId(db, actor.userId);
  const review = await getKitchenReviewByIdRepo(db, parsed.reviewId);
  if (!kitchen || !review || review.kitchen_id !== kitchen.id) {
    throw new AppError("FORBIDDEN", "Only the owning home chef may reply to this review.");
  }
  if (review.chef_reply !== null) {
    throw new AppError("CONFLICT", "A chef reply has already been posted on this review.");
  }

  const svc = options?.serviceClient ?? createServiceRoleClient();
  const updated = await saveChefReviewReplyRepo(svc, review.id, parsed.reply);
  revalidatePublicKitchens(kitchen.slug);
  return updated;
}

/** Lists reviews for a kitchen under `aal2` admin moderation, including hidden entries. */
export async function listKitchenReviewsForAdmin(
  kitchenId: string,
  client?: TypedSupabaseClient
): Promise<PublicKitchenReviewView[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const rows = await listKitchenReviewsForModerationRepo(db, uuidSchema.parse(kitchenId), 30);
  return rows.map((row) => ({
    id: row.id,
    rating: row.rating,
    tags: row.tags,
    comment: row.comment,
    chefReply: row.chef_reply,
    chefRepliedAt: row.chef_replied_at,
    createdAt: row.created_at,
    reviewerName: row.profiles?.full_name?.trim() || "Verified Diner",
    isHidden: row.is_hidden,
  }));
}

/** Hides or restores a review under `aal2` Admin authority and logs an audit trail. */
export async function moderateKitchenReview(
  input: unknown,
  options?: { readonly client?: TypedSupabaseClient; readonly serviceClient?: TypedSupabaseClient }
): Promise<Tables<"kitchen_reviews">> {
  const db = options?.client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const parsed = moderateKitchenReviewSchema.parse(input);

  const updated = await setKitchenReviewHiddenRepo(db, parsed.reviewId, parsed.isHidden);
  const svc = options?.serviceClient ?? createServiceRoleClient();
  const kitchen = await getApprovedKitchenById(svc, updated.kitchen_id).catch(() => null);

  await insertAuditLog(svc, {
    actorId: actor.userId,
    actorRole: "admin",
    action: parsed.isHidden ? "review.hidden" : "review.restored",
    entityType: "kitchen_reviews",
    entityId: updated.id,
    metadata: { kitchen_id: updated.kitchen_id, is_hidden: parsed.isHidden },
  }).catch(() => undefined);

  revalidatePublicKitchens(kitchen?.slug);
  return updated;
}
